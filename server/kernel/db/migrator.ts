// Chạy các tệp migration SQL chưa chạy, theo thứ tự tên tệp. Giữ khoá để hai hàm chạy song song không chạy trùng.
// Migration chỉ thêm, không sửa tệp đã chạy: dữ liệu đang có luôn được giữ.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { Database } from './database.js';

const MIG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export const migrationFiles = () => readdirSync(MIG_DIR).filter(f => f.endsWith('.sql')).sort();

export class Migrator {
  private done: Promise<void> | null = null;
  constructor(private readonly db: Database) {}

  migrate(): Promise<void> {
    if (!this.done) this.done = this.run().catch(e => { this.done = null; throw e; });
    return this.done;
  }

  private async run() {
    await this.db.tx(async t => {
      await t.query('select pg_advisory_xact_lock(7270011)');
      await t.query(`create table if not exists schema_migration (name text primary key, at timestamptz not null default now())`);
    });
    const done = new Set((await this.db.query<{ name: string }>('select name from schema_migration')).map(r => r.name));
    for (const f of migrationFiles()) {
      if (done.has(f)) continue;
      const sqlText = readFileSync(path.join(MIG_DIR, f), 'utf8');
      await this.db.tx(async t => {
        // khoá theo giao dịch: nhiều hàm Vercel khởi động cùng lúc thì chỉ một hàm chạy migration, hàm kia chờ rồi bỏ qua
        await t.query('select pg_advisory_xact_lock(7270011)');
        if ((await t.query('select 1 from schema_migration where name = $1', [f])).length) return;
        for (const stmt of splitSql(sqlText)) await t.query(stmt);
        await t.query('insert into schema_migration(name) values ($1)', [f]);
      });
    }
  }
}

// tách lệnh theo dấu ";" cuối dòng, giữ nguyên khối $$ … $$ của hàm
export function splitSql(s: string): string[] {
  const out: string[] = [];
  let cur = '', inDollar = false;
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
