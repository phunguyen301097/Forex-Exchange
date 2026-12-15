// Lớp truy cập cơ sở dữ liệu PostgreSQL.
// Môi trường thật (dev, uat, production trên Vercel): biến DATABASE_URL trỏ tới Postgres (Neon, Supabase…), dùng thư viện postgres.js.
// Chạy máy cá nhân và kiểm thử tự động: không có DATABASE_URL thì dùng PGlite (Postgres chạy trong tiến trình Node),
// lưu ở thư mục PGLITE_DIR, hoặc trong bộ nhớ nếu PGLITE_DIR=memory.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

const MIG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

let impl = null;

// Đo thời gian theo từng yêu cầu API (Server-Timing): số câu truy vấn, tổng thời gian chờ CSDL, câu nhanh nhất (≈ độ trễ mạng tới CSDL).
export const timing = new AsyncLocalStorage();
const timed = async run => {
  const s = timing.getStore();
  if (!s) return run();
  const t0 = performance.now();
  try { return await run(); } finally { const ms = performance.now() - t0; s.n++; s.db += ms; if (ms < s.min) s.min = ms; }
};

async function makeImpl() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { default: postgres } = await import('postgres');
    // Nhóm kết nối: mặc định 5 kết nối mỗi phiên bản hàm, để các câu chạy song song (Promise.all) thật sự song song
    // và việc bot chạy nền (waitUntil) không chặn câu trả lời. Dùng chuỗi kết nối pooled (pgbouncer) của Neon nên không lo cạn kết nối.
    // prepare: false để chạy được qua pgbouncer. Lưu ý: khi đó câu có tham số tốn 2 lượt đi về (mô tả rồi chạy), câu không tham số 1 lượt,
    // nên các câu nóng (danh mục, kiểm tra khởi động) viết không tham số và gộp nhiều phần vào một câu.
    const sql = postgres(url, { max: Number(process.env.DB_POOL_MAX || 5), prepare: false, idle_timeout: 20, connect_timeout: 15,
      types: { numeric: { to: 1700, from: [1700], serialize: x => String(x), parse: x => Number(x) }, bigint: { to: 20, from: [20], serialize: x => String(x), parse: x => Number(x) } } });
    return {
      kind: 'postgres',
      query: (text, params = []) => timed(async () => [...(await sql.unsafe(text, params.map(v => (v === undefined ? null : v))))]),
      exec: async text => { await sql.unsafe(text); },
      tx: async fn => sql.begin(async t => fn({ query: (q, p = []) => timed(async () => [...(await t.unsafe(q, p.map(v => (v === undefined ? null : v))))]) })),
      end: () => sql.end({ timeout: 5 }),
    };
  }
  const PG = '@electric-sql/pglite'; // tên để trong biến: gói chỉ dùng khi chạy thử, không đóng gói lên Vercel
  const { PGlite } = await import(PG);
  const dir = process.env.PGLITE_DIR || '.data/pglite';
  const pg = dir === 'memory' ? new PGlite() : new PGlite(dir);
  await pg.waitReady;
  const fix = rows => rows.map(r => { for (const k in r) { const v = r[k]; if (typeof v === 'bigint') r[k] = Number(v); } return r; });
  const parsers = { 1700: v => Number(v), 20: v => Number(v) };
  let chain = Promise.resolve(); // PGlite chỉ có một kết nối: xếp hàng các giao dịch
  const query = (text, params = []) => timed(async () => fix((await pg.query(text, params, { parsers })).rows));
  return {
    kind: 'pglite',
    query,
    exec: async text => { await pg.exec(text); },
    tx: fn => { const run = chain.then(() => pg.transaction(t => fn({ query: (q, p = []) => timed(async () => fix((await t.query(q, p, { parsers })).rows)) }))); chain = run.catch(() => {}); return run; },
    end: () => pg.close(),
  };
}

export async function db() {
  if (!impl) impl = makeImpl().catch(e => { impl = null; throw e; });
  return impl;
}
export const q = async (text, params) => (await db()).query(text, params);
export const one = async (text, params) => (await q(text, params))[0] || null;
export const tx = async fn => (await db()).tx(fn);
export const dbKind = async () => (await db()).kind;
export async function closeDb() { if (impl) { const d = await impl; impl = null; await d.end(); } }

export const migrationFiles = () => readdirSync(MIG_DIR).filter(f => f.endsWith('.sql')).sort();

// Chạy các tệp migration chưa chạy, theo thứ tự tên tệp. Giữ khoá để hai hàm chạy song song không chạy trùng.
let migrated = null;
export function migrate() {
  if (!migrated) migrated = (async () => {
    const d = await db();
    await d.tx(async t => {
      await t.query('select pg_advisory_xact_lock(7270011)');
      await t.query(`create table if not exists schema_migration (name text primary key, at timestamptz not null default now())`);
    });
    const done = new Set((await d.query('select name from schema_migration')).map(r => r.name));
    const files = migrationFiles();
    for (const f of files) {
      if (done.has(f)) continue;
      const sqlText = readFileSync(path.join(MIG_DIR, f), 'utf8');
      await d.tx(async t => {
        // khoá theo giao dịch: nhiều hàm Vercel khởi động cùng lúc thì chỉ một hàm chạy migration, hàm kia chờ rồi bỏ qua
        await t.query('select pg_advisory_xact_lock(7270011)');
        const again = await t.query('select 1 from schema_migration where name = $1', [f]);
        if (again.length) return;
        // tách lệnh theo dấu ";" cuối dòng, giữ nguyên khối $$ … $$ của hàm
        for (const stmt of splitSql(sqlText)) await t.query(stmt);
        await t.query('insert into schema_migration(name) values ($1)', [f]);
      });
    }
  })().catch(e => { migrated = null; throw e; });
  return migrated;
}

export function splitSql(s) {
  const out = []; let cur = '', inDollar = false;
  for (const line of s.split('\n')) {
    const t = line.trim();
    if (!inDollar && (t.startsWith('--') || !t)) continue;
    cur += line + '\n';
    const n = (line.match(/\$\$/g) || []).length;
    if (n % 2 === 1) inDollar = !inDollar;
    if (!inDollar && t.endsWith(';')) { out.push(cur.trim().replace(/;$/, '')); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
