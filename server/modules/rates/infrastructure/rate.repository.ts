// SQL của bảng rate, rate_tick, import_batch. Module khác không đụng trực tiếp các bảng này.
import type { Executor, Row } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { RateFlag, RateKind } from '../../../../shared/contracts/catalog.js';
import type { Quote, RateKey } from '../domain/rate.js';

export type { BulkRow } from '../domain/import-rows.js';
import type { BulkRow } from '../domain/import-rows.js';

export class RateRepository {
  constructor(private readonly db: Executor) {}

  current(k: RateKey, ex: Executor = this.db) {
    // stamp: updated_at tính bằng micro giây, dạng chữ, để so khớp đúng khi ghi (Date của JS chỉ tới mili giây,
    // và postgres.js tự đổi tham số kiểu timestamptz thành Date nên không so bằng timestamptz được)
    return one<{ flag: RateFlag; buy: number; sell: number; mid: number; bot_mid: number | null; bot_src_time: string | null; stamp: string; at_ms: number }>(ex,
      `select flag, buy, sell, mid, bot_mid, bot_src_time, (extract(epoch from updated_at) * 1000000)::bigint::text as stamp, (extract(epoch from updated_at) * 1000)::float8 as at_ms
       from rate where market_id = $1 and kind = $2 and d = $3`, [k.market_id, k.kind, k.d]);
  }
  async exists(k: RateKey) { return !!(await one(this.db, `select 1 as x from rate where market_id = $1 and kind = $2 and d = $3`, [k.market_id, k.kind, k.d])); }
  previous(k: RateKey, ex: Executor = this.db) {
    return one<{ mid: number; d: string }>(ex, `select mid, d::text as d from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [k.market_id, k.kind, k.d]);
  }

  /** Ghi số bot. Điều kiện where giữ an toàn khi bot và chuyên viên ghi cùng lúc: chỉ đè dòng số bot,
   *  hoặc đúng dòng nhập tay đã xét (replaceManualAt = stamp lúc đọc); chuyên viên vừa nhập lại thì thôi.
   *  Trả về true nếu số đã lên bảng điện. */
  async upsertAuto(k: RateKey, q: Quote, source: string, srcTime: string | null, ex: Executor = this.db, replaceManualAt: string | null = null) {
    const r = await ex.query(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, src_time, bot_mid, bot_src_time, updated_at) values ($1,$2,$3,$4,$5,$6,'auto',$7,$8,$6,$8, now())
      on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, flag = 'auto', source = excluded.source, src_time = excluded.src_time,
        bot_mid = excluded.bot_mid, bot_src_time = excluded.bot_src_time, updated_by = null, updated_at = now()
      where rate.flag in ('auto', 'held') or (rate.flag = 'manual' and (extract(epoch from rate.updated_at) * 1000000)::bigint::text = $9::text)
      returning 1 as x`, [k.market_id, k.kind, k.d, q.buy, q.sell, q.mid, source, srcTime, replaceManualAt]);
    return r.length > 0;
  }
  /** Số bot không lên bảng điện (dòng nhập tay chưa có số mới): vẫn nhớ số bot đọc để lần sau so. */
  async noteBotReading(k: RateKey, q: Quote, srcTime: string | null, ex: Executor = this.db) {
    await ex.query(`update rate set bot_mid = $4, bot_src_time = $5 where market_id = $1 and kind = $2 and d = $3 and flag = 'manual'`, [k.market_id, k.kind, k.d, q.mid, srcTime]);
  }
  async upsertManual(ex: Executor, k: RateKey, q: Quote, userId: number) {
    await ex.query(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6,'manual','Nhập tay',$7, now())
      on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, flag = 'manual', source = 'Nhập tay', updated_by = excluded.updated_by, updated_at = now()`,
    [k.market_id, k.kind, k.d, q.buy, q.sell, q.mid, userId]);
  }

  /** Ghi số giữ ngày trước cho ngày còn trống. Dòng đã có (vừa có người nhập hoặc bot đọc được) thì thôi. Trả về true nếu đã ghi. */
  async insertHeld(ex: Executor, k: RateKey, q: Quote, fromD: string, userId: number | null) {
    const r = await ex.query(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6,'held',$7,$8, now())
      on conflict (market_id, kind, d) do nothing returning 1 as x`, [k.market_id, k.kind, k.d, q.buy, q.sell, q.mid, 'Giữ số ngày ' + fromD.split('-').reverse().join('/'), userId]);
    return r.length > 0;
  }
  /** Dòng có số liền trước (kèm mua, bán) để giữ cho ngày thiếu. */
  previousQuote(k: RateKey, ex: Executor = this.db) {
    return one<{ d: string; buy: number | null; sell: number | null; mid: number }>(ex, `select d::text as d, buy, sell, mid from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [k.market_id, k.kind, k.d]);
  }

  lastTickMid(k: RateKey, ex: Executor = this.db) {
    return one<{ mid: number }>(ex, `select mid from rate_tick where market_id = $1 and kind = $2 and d = $3 order by at desc limit 1`, [k.market_id, k.kind, k.d]);
  }
  async insertTick(k: RateKey, q: Quote, ex: Executor = this.db) {
    await ex.query(`insert into rate_tick(market_id, kind, d, buy, sell, mid) values ($1,$2,$3,$4,$5,$6)`, [k.market_id, k.kind, k.d, q.buy, q.sell, q.mid]);
  }
  async purgeTicks() { await this.db.query(`delete from rate_tick where at < now() - interval '400 days'`); }

  /** Nạp hàng loạt (lịch sử, dữ liệu mẫu): mỗi lượt 4.000 dòng. overwriteHistory: chỉ ghi đè số lịch sử cũ, không đụng số bot hay số nhập tay. */
  async insertBulk(rows: BulkRow[], flag: RateFlag, source: string, userId: number | null = null, { overwriteHistory = false } = {}) {
    let n = 0;
    for (let k = 0; k < rows.length; k += 4000) {
      const part = rows.slice(k, k + 4000).map(([market_id, kind, d, buy, sell, mid]) => ({ market_id, kind, d, buy, sell, mid }));
      const r = await this.db.query(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, updated_by)
      select x.market_id, x.kind, x.d, x.buy, x.sell, x.mid, $2, $3, $4 from jsonb_to_recordset($1::text::jsonb) as x(market_id text, kind text, d date, buy numeric, sell numeric, mid numeric)
      on conflict (market_id, kind, d) do ${overwriteHistory ? `update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, source = excluded.source, updated_by = excluded.updated_by, updated_at = now() where rate.flag = 'history'` : 'nothing'}
      returning 1 as x`, [JSON.stringify(part), flag, source, userId]);
      n += r.length;
    }
    return n;
  }
  async logImport(userName: string, file: string, rows: number, ok: number, note: string | null) {
    await this.db.query(`insert into import_batch(user_name, file, rows, ok, note) values ($1,$2,$3,$4,$5)`, [userName, file, rows, ok, note]);
  }
  firstNonHistory(marketId: string) {
    return one<{ d: string; mid: number }>(this.db, `select d::text as d, mid from rate where market_id = $1 and kind = 'listed' and flag <> 'history' order by d limit 1`, [marketId]);
  }

  /* ---------- Query (read side) ---------- */
  range(from: string, to: string) {
    return this.db.query<{ market_id: string; kind: RateKind; d: string; buy: number | null; sell: number | null; mid: number; flag: RateFlag; source: string }>(
      `select market_id, kind, d::text as d, buy, sell, mid, flag, source from rate where d >= $1 and d < $2 order by d`, [from, to]);
  }
  /** Bảng điện: MỘT câu lấy số hôm nay, tham chiếu, các lần đổi trong ngày và cảnh báo thiếu số của mọi thị trường. */
  boardCells(keys: { market_id: string; kind: RateKind; d: string; akind: string }[]) {
    return this.db.query<Row>(`select k.market_id, k.kind,
      (select row_to_json(x) from (select r.d::text as d, r.buy, r.sell, r.mid, r.flag, r.source, r.src_time, r.updated_at from rate r
         where r.market_id = k.market_id and r.kind = k.kind and r.d = k.d) x) as cur,
      (select row_to_json(x) from (select r.d::text as d, r.buy, r.sell, r.mid, r.source from rate r
         where r.market_id = k.market_id and r.kind = k.kind and r.d < k.d order by r.d desc limit 1) x) as ref,
      (select coalesce(json_agg(x order by x.at), '[]') from (select t.at, t.buy, t.sell, t.mid from rate_tick t
         where t.market_id = k.market_id and t.kind = k.kind and t.d = k.d) x) as ticks,
      exists(select 1 from alert a where a.market_id = k.market_id and a.kind = k.akind and a.d = k.d and a.open) as missing
    from json_to_recordset($1::text::json) as k(market_id text, kind text, d date, akind text)`, [JSON.stringify(keys)]);
  }
  coverage() {
    return this.db.query<Row>(`select market_id, kind, min(d)::text as d0, max(d)::text as d1, count(*)::int as n,
     count(*) filter (where flag = 'history')::int as hist, count(*) filter (where flag = 'auto')::int as auto, count(*) filter (where flag = 'manual')::int as manual
     from rate group by market_id, kind`);
  }
  daysSince(from: string) { return this.db.query<{ market_id: string; kind: string; d: string }>(`select market_id, kind, d::text as d from rate where d >= $1`, [from]); }
  imports() { return this.db.query(`select id, at, user_name, file, rows, ok, note from import_batch order by at desc limit 50`); }
  autoListedSince(from: string) { return this.db.query<{ market_id: string; d: string; mid: number }>(`select market_id, d::text as d, mid from rate where kind = 'listed' and flag = 'auto' and d >= $1`, [from]); }
  series(marketId: string, kind: RateKind) { return this.db.query<{ d: string; mid: number }>(`select d::text as d, mid from rate where market_id = $1 and kind = $2 order by d`, [marketId, kind]); }
  flagsSince(from: string) { return this.db.query(`select market_id, kind, flag from rate where d >= $1`, [from]); }
}
