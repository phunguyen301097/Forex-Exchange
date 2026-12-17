// SQL quản lý dữ liệu tỷ giá (Quản trị › Dữ liệu tỷ giá): xem từng dòng kèm cờ đáng ngờ, lịch sử một dòng,
// thùng rác, xoá mềm, khôi phục, sửa hàng loạt, hoàn tác lần nạp. Bảng của module tỷ giá: rate, rate_tick, rate_trash,
// rate_change, import_batch, import_overwrite. Lịch sử một dòng đọc thêm rate_edit (vết nhập tay) và app_user, chỉ đọc.
import type { Executor, Row } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { RateKind } from '../../../../shared/contracts/catalog.js';
import type { RateKey } from '../domain/rate.js';

export interface RateFilter {
  market?: string; kind?: RateKind; from?: string; to?: string; origin?: string; batch?: number; flagged?: boolean;
}
export interface RangeSel { market: string; kind: RateKind; from: string; to: string }
export interface ChangeRow {
  userId: number | null; userName: string; action: 'edit' | 'add' | 'delete' | 'restore' | 'scale' | 'undo';
  key?: RateKey; range?: RangeSel; old?: unknown; new?: unknown; count?: number; reason: string; batchId?: number | null;
}

/** Điều kiện lọc chung; tham số bắt đầu từ $base. */
function where(f: RateFilter, base: number) {
  const c: string[] = [], p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); c.push(sql.replace('?', '$' + (base + p.length - 1))); };
  if (f.market) add('r.market_id = ?', f.market);
  if (f.kind) add('r.kind = ?', f.kind);
  if (f.origin) add('r.flag = ?', f.origin);
  if (f.batch) add('r.batch_id = ?', f.batch);
  return { sql: c.length ? 'where ' + c.join(' and ') : '', params: p };
}

const COLS = `market_id, kind, d, buy, sell, mid, flag, source, src_time, bot_mid, bot_src_time, batch_id, updated_at, updated_by`;

export class DataAdminRepository {
  constructor(private readonly db: Executor) {}

  /** Một trang dòng số, mới nhất trước, kèm số ngày liền trước và cờ đáng ngờ:
   *  jump (lệch quá thrDay % so với ngày có số liền trước), buySell (mua cao hơn bán), weekend, holiday. */
  browse(f: RateFilter, thrDay: number, size: number, page: number) {
    const w = where(f, 6);
    return this.db.query<Row>(`with s as (
        select r.market_id, r.kind, r.d, r.buy, r.sell, r.mid, r.flag, r.source, r.src_time, r.batch_id, r.updated_at, r.updated_by,
          lag(r.mid) over (partition by r.market_id, r.kind order by r.d) as prev_mid
        from rate r ${w.sql}
      ), t as (
        select s.*, array_remove(array[
          case when s.prev_mid > 0 and abs(s.mid / s.prev_mid - 1) * 100 > $1 then 'jump' end,
          case when s.buy > s.sell then 'buySell' end,
          case when extract(isodow from s.d) in (6, 7) then 'weekend' end,
          case when exists(select 1 from holiday h where s.market_id = any(h.markets) and (h.d = s.d or h.md = to_char(s.d, 'MM-DD'))) then 'holiday' end
        ], null) as flags
        from s where ($2::date is null or s.d >= $2::date) and ($3::date is null or s.d <= $3::date)
      )
      select t.market_id, t.kind, t.d::text as d, t.buy, t.sell, t.mid, t.prev_mid, t.flag, t.source, t.src_time, t.batch_id, t.updated_at,
        u.name as updated_by_name, b.file as batch_file, t.flags, count(*) over ()::int as total
      from t left join app_user u on u.id = t.updated_by left join import_batch b on b.id = t.batch_id
      where (not $4::boolean or cardinality(t.flags) > 0)
      order by t.d desc, t.market_id, t.kind limit $5 offset ${(page - 1) * size}`,
    [thrDay, f.from ?? null, f.to ?? null, !!f.flagged, size, ...w.params]);
  }

  /** Dòng đang có của một ngày, kèm người sửa và lần nạp. */
  row(k: RateKey, ex: Executor = this.db) {
    return one<Row>(ex, `select r.market_id, r.kind, r.d::text as d, r.buy, r.sell, r.mid, r.flag, r.source, r.src_time, r.bot_mid, r.bot_src_time,
        r.batch_id, r.updated_at, u.name as updated_by_name, b.file as batch_file
      from rate r left join app_user u on u.id = r.updated_by left join import_batch b on b.id = r.batch_id
      where r.market_id = $1 and r.kind = $2 and r.d = $3`, [k.market_id, k.kind, k.d]);
  }

  /** Mọi việc đã xảy ra với một dòng, mới nhất trước: quản lý dữ liệu (kể cả thao tác theo khoảng có chứa ngày đó),
   *  nhập tay, xoá vào thùng rác. */
  history(k: RateKey) {
    return this.db.query<Row>(`select * from (
        select c.at, c.user_name as who, c.action, c.old, c.new, c.reason, c.count, c.d_from::text as d_from, c.d_to::text as d_to, c.batch_id
          from rate_change c where c.market_id = $1 and c.kind = $2 and (c.d = $3 or ($3 between c.d_from and c.d_to))
        union all
        select e.at, e.user_name, 'manual', jsonb_build_object('buy', e.old_buy, 'sell', e.old_sell, 'mid', e.old_mid),
          jsonb_build_object('buy', e.new_buy, 'sell', e.new_sell, 'mid', e.new_mid), e.reason, null, null, null, null
          from rate_edit e where e.market_id = $1 and e.kind = $2 and e.d = $3
      ) h order by at desc limit 200`, [k.market_id, k.kind, k.d]);
  }

  insertChange(c: ChangeRow, ex: Executor = this.db) {
    return ex.query(`insert into rate_change(user_id, user_name, action, market_id, kind, d, d_from, d_to, old, new, count, reason, batch_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9::text::jsonb,$10::text::jsonb,$11,$12,$13)`,
    [c.userId, c.userName, c.action, c.key?.market_id ?? c.range?.market ?? null, c.key?.kind ?? c.range?.kind ?? null, c.key?.d ?? null,
      c.range?.from ?? null, c.range?.to ?? null, c.old == null ? null : JSON.stringify(c.old), c.new == null ? null : JSON.stringify(c.new),
      c.count ?? null, c.reason, c.batchId ?? null]);
  }

  /** Một vết cho mỗi dòng (xoá theo danh sách, khôi phục): ghi một câu. */
  async insertChanges(ex: Executor, by: { id: number | null; name: string }, action: 'delete' | 'restore', rows: { market_id: string; kind: string; d: string; mid?: number }[], reason: string) {
    if (!rows.length) return;
    await ex.query(`insert into rate_change(user_id, user_name, action, market_id, kind, d, old, reason)
      select $1, $2, $3, x.market_id, x.kind, x.d, case when x.mid is null then null else jsonb_build_object('mid', x.mid) end, $5
      from jsonb_to_recordset($4::text::jsonb) as x(market_id text, kind text, d date, mid numeric)`,
    [by.id, by.name, action, JSON.stringify(rows.map(({ market_id, kind, d, mid }) => ({ market_id, kind, d, mid: action === 'delete' ? mid : null }))), reason]);
  }

  /** Chuyển dòng vào thùng rác rồi xoá khỏi rate (cùng nến trong ngày của các ngày đó). Trả về các dòng đã chuyển. */
  async trash(ex: Executor, sel: { keys?: RateKey[]; range?: RangeSel; batch?: number; onlyHistory?: boolean }, by: { id: number | null; name: string }, reason: string) {
    const cond = sel.keys
      ? `(r.market_id, r.kind, r.d) in (select x.market_id, x.kind, x.d from jsonb_to_recordset($4::text::jsonb) as x(market_id text, kind text, d date))`
      : sel.range ? `r.market_id = $4 and r.kind = $5 and r.d between $6::date and $7::date`
        : `r.batch_id = $4${sel.onlyHistory ? ` and r.flag = 'history'` : ''}`;
    const params = sel.keys ? [JSON.stringify(sel.keys)] : sel.range ? [sel.range.market, sel.range.kind, sel.range.from, sel.range.to] : [sel.batch];
    const moved = await ex.query<{ market_id: string; kind: string; d: string; mid: number }>(`with del as (
        delete from rate r where ${cond} returning r.*
      ), ins as (
        insert into rate_trash(${COLS}, deleted_by, deleted_by_name, reason)
        select ${COLS}, $1, $2, $3 from del returning market_id, kind, d::text as d, mid
      ) select * from ins`, [by.id, by.name, reason, ...params]);
    if (moved.length) await ex.query(`delete from rate_tick t using jsonb_to_recordset($1::text::jsonb) as x(market_id text, kind text, d date)
      where t.market_id = x.market_id and t.kind = x.kind and t.d = x.d`, [JSON.stringify(moved.map(({ market_id, kind, d }) => ({ market_id, kind, d })))]);
    return moved;
  }

  trashList(size: number, page: number, days: number) {
    return this.db.query<Row>(`select id, market_id, kind, d::text as d, buy, sell, mid, flag, source, batch_id, deleted_at, deleted_by_name, reason,
        deleted_at + make_interval(days => $3) as purge_at, count(*) over ()::int as total
      from rate_trash order by deleted_at desc, id desc limit $1 offset $2`, [size, (page - 1) * size, days]);
  }

  /** Khôi phục: chỉ trả lại ngày đang trống; ngày đã có số khác thì giữ trong thùng rác và báo lại. */
  async restore(ex: Executor, ids: number[]) {
    const back = await ex.query<{ id: number; market_id: string; kind: string; d: string }>(`with c as (
        select t.* from rate_trash t where t.id = any($1::bigint[])
          and not exists(select 1 from rate r where r.market_id = t.market_id and r.kind = t.kind and r.d = t.d)
      ), one_per_day as (
        select distinct on (market_id, kind, d) * from c order by market_id, kind, d, deleted_at desc
      ), ins as (
        insert into rate(${COLS}) select ${COLS} from one_per_day on conflict do nothing returning market_id, kind, d
      ) select o.id, o.market_id, o.kind, o.d::text as d from one_per_day o join ins i on i.market_id = o.market_id and i.kind = o.kind and i.d = o.d`, [ids]);
    if (back.length) await ex.query(`delete from rate_trash where id = any($1::bigint[])`, [back.map(b => b.id)]);
    return back;
  }

  purgeTrash(days: number) { return this.db.query(`delete from rate_trash where deleted_at < now() - make_interval(days => $1)`, [days]); }

  /** Nhân mua, bán, trung bình (và nến trong ngày) trong một khoảng với hệ số. Trả về số dòng đã sửa. */
  async scale(ex: Executor, r: RangeSel, factor: number, userId: number) {
    const rows = await ex.query(`update rate set buy = buy * $5, sell = sell * $5, mid = mid * $5, updated_by = $6, updated_at = now()
      where market_id = $1 and kind = $2 and d between $3::date and $4::date returning 1 as x`, [r.market, r.kind, r.from, r.to, factor, userId]);
    await ex.query(`update rate_tick set buy = buy * $5, sell = sell * $5, mid = mid * $5
      where market_id = $1 and kind = $2 and d between $3::date and $4::date`, [r.market, r.kind, r.from, r.to, factor]);
    return rows.length;
  }

  /** Hoàn tác lần nạp, bước 1: trả lại số lịch sử cũ mà lần nạp đã ghi đè (chỉ dòng còn đúng là số của lần nạp này). */
  async restoreOverwritten(ex: Executor, batchId: number) {
    const r = await ex.query(`update rate r set buy = o.buy, sell = o.sell, mid = o.mid, source = o.source, batch_id = o.prev_batch, updated_at = now()
      from import_overwrite o where o.batch_id = $1 and r.market_id = o.market_id and r.kind = o.kind and r.d = o.d and r.batch_id = $1 and r.flag = 'history'
      returning 1 as x`, [batchId]);
    return r.length;
  }
  /** Dòng của lần nạp đã bị sửa sau đó (không còn là số lịch sử): giữ lại khi hoàn tác. */
  keptAfterEdit(ex: Executor, batchId: number) {
    return ex.query<{ market_id: string; kind: string; d: string; flag: string }>(`select market_id, kind, d::text as d, flag from rate where batch_id = $1 and flag <> 'history' order by d limit 500`, [batchId]);
  }
  async markUndone(ex: Executor, batchId: number, by: string, note: string) {
    await ex.query(`update import_batch set undone_at = now(), undone_by = $2, undo_note = $3 where id = $1`, [batchId, by, note]);
  }
  batch(id: number) {
    return one<Row>(this.db, `select b.id, b.at, b.user_name, b.file, b.rows, b.ok, b.mode, b.source, b.note, b.errors, b.undone_at, b.undone_by, b.undo_note,
        (select count(*)::int from rate r where r.batch_id = b.id) as live,
        (select count(*)::int from rate r where r.batch_id = b.id and r.flag <> 'history') as edited,
        (select count(*)::int from import_overwrite o where o.batch_id = b.id) as overwrote,
        (select coalesce(json_agg(x order by x.market_id, x.kind), '[]') from (select market_id, kind, count(*)::int as n, min(d)::text as d0, max(d)::text as d1
          from rate r where r.batch_id = b.id group by market_id, kind) x) as markets
      from import_batch b where b.id = $1`, [id]);
  }
}
