// Cổng (port) truy cập PostgreSQL dùng chung cho mọi repository.
// Môi trường thật (dev, uat, production trên Vercel): biến DATABASE_URL trỏ tới Postgres (Neon…), dùng thư viện postgres.js.
// Chạy máy cá nhân và kiểm thử tự động: không có DATABASE_URL thì dùng PGlite (Postgres chạy trong tiến trình Node),
// lưu ở thư mục PGLITE_DIR, hoặc trong bộ nhớ nếu PGLITE_DIR=memory.
import { timed } from './timing.js';

export type Row = Record<string, any>;
export type Params = readonly unknown[];

/** Thực thi câu SQL: dùng chung cho kết nối thường và giao dịch. Repository chỉ phụ thuộc vào kiểu này. */
export interface Executor {
  query<T extends Row = Row>(text: string, params?: Params): Promise<T[]>;
}

export interface Database extends Executor {
  readonly kind: 'postgres' | 'pglite';
  exec(text: string): Promise<void>;
  tx<T>(fn: (t: Executor) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

export const one = async <T extends Row = Row>(ex: Executor, text: string, params?: Params): Promise<T | null> =>
  (await ex.query<T>(text, params))[0] ?? null;

const nulls = (p: Params = []) => p.map(v => (v === undefined ? null : v));

async function postgresDb(url: string): Promise<Database> {
  const { default: postgres } = await import('postgres');
  // Nhóm kết nối: mặc định 5 kết nối mỗi phiên bản hàm, để các câu chạy song song (Promise.all) thật sự song song
  // và việc bot chạy nền (waitUntil) không chặn câu trả lời. Dùng chuỗi kết nối pooled (pgbouncer) của Neon nên không lo cạn kết nối.
  // prepare: false để chạy được qua pgbouncer. Lưu ý: khi đó câu có tham số tốn 2 lượt đi về (mô tả rồi chạy), câu không tham số 1 lượt,
  // nên các câu nóng (danh mục, kiểm tra khởi động) viết không tham số và gộp nhiều phần vào một câu.
  const sql = postgres(url, {
    max: Number(process.env.DB_POOL_MAX || 5), prepare: false, idle_timeout: 20, connect_timeout: 15,
    types: {
      numeric: { to: 1700, from: [1700], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
      bigint: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
    },
  });
  type Unsafe = { unsafe(text: string, params?: any[]): PromiseLike<Iterable<unknown>> };
  const run = (s: Unsafe) =>
    <T extends Row>(text: string, params?: Params) => timed(async () => [...(await s.unsafe(text, nulls(params) as any[]))] as unknown as T[]);
  return {
    kind: 'postgres',
    query: run(sql as unknown as Unsafe),
    exec: async text => { await sql.unsafe(text); },
    tx: async fn => (await sql.begin(t => fn({ query: run(t as unknown as Unsafe) }))) as any,
    end: () => sql.end({ timeout: 5 }),
  };
}

async function pgliteDb(): Promise<Database> {
  const PG = '@electric-sql/pglite'; // tên để trong biến: gói chỉ dùng khi chạy thử, không đóng gói lên Vercel
  const { PGlite } = (await import(PG)) as typeof import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || '.data/pglite';
  const pg = dir === 'memory' ? new PGlite() : new PGlite(dir);
  await pg.waitReady;
  const fix = (rows: Row[]) => rows.map(r => { for (const k in r) { const v = r[k]; if (typeof v === 'bigint') r[k] = Number(v); } return r; });
  const parsers = { 1700: (v: string) => Number(v), 20: (v: string) => Number(v) };
  let chain: Promise<unknown> = Promise.resolve(); // PGlite chỉ có một kết nối: xếp hàng các giao dịch
  type Q = { query: (text: string, params?: any[], opts?: any) => Promise<{ rows: Row[] }> };
  const run = (s: Q) => <T extends Row>(text: string, params?: Params) => timed(async () => fix((await s.query(text, nulls(params) as any[], { parsers })).rows) as T[]);
  return {
    kind: 'pglite',
    query: run(pg as unknown as Q),
    exec: async text => { await pg.exec(text); },
    tx: <T>(fn: (t: Executor) => Promise<T>) => {
      const p = chain.then(() => pg.transaction(t => fn({ query: run(t as unknown as Q) })));
      chain = p.catch(() => {});
      return p as Promise<T>;
    },
    end: () => pg.close(),
  };
}

/** Kết nối dùng lại trong suốt vòng đời tiến trình (một phiên bản hàm Vercel). */
export class Connection implements Database {
  private impl: Promise<Database> | null = null;
  private get db(): Promise<Database> {
    if (!this.impl) {
      const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
      this.impl = (url ? postgresDb(url) : pgliteDb()).catch(e => { this.impl = null; throw e; });
    }
    return this.impl;
  }
  get kind(): Database['kind'] { return process.env.DATABASE_URL || process.env.POSTGRES_URL ? 'postgres' : 'pglite'; }
  async query<T extends Row = Row>(text: string, params?: Params) { return (await this.db).query<T>(text, params); }
  async exec(text: string) { return (await this.db).exec(text); }
  async tx<T>(fn: (t: Executor) => Promise<T>) { return (await this.db).tx(fn); }
  async end() {
    if (!this.impl) return;
    const d = await this.impl;
    this.impl = null;
    await d.end();
  }
}
