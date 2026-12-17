import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { HolidayRow, Market, Source } from '../../../../shared/contracts/catalog.js';
import { mergeSettings } from '../../settings/index.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import { HOLIDAYS, MARKETS, SOURCES } from '../domain/seed-data.js';

const js = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);

export interface CatalogSnapshot extends Settings { markets: Market[]; sources: Source[]; holidays: HolidayRow[]; lastRatesRun: string | null }

export class CatalogRepository {
  constructor(private readonly db: Executor) {}

  /** Read model nóng của bảng điện: thị trường, nguồn, ngày nghỉ, tham số, ngưỡng, lần chạy bot tỷ giá gần nhất,
   *  gộp trong MỘT câu không tham số (một lượt đi về tới CSDL). */
  async snapshot(): Promise<CatalogSnapshot> {
    const [r] = await this.db.query(`select
    (select coalesce(json_agg(m order by m.ord), '[]') from (select id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule, aliases from market where active) m) as markets,
    (select coalesce(json_agg(s order by s.market_id, s.kind), '[]') from (select id, market_id, kind, name, url, lvl, rule, run_at, run_at2, lag, retry, gap, fallback, enabled, reader, opts, deadline, reader = 'manual' as manual from source where market_id in (select id from market where active)) s) as sources,
    (select coalesce(json_agg(h order by coalesce(h.md, substr(h.d, 6, 5)), h.id), '[]') from (select id, md, d::text as d, markets, note from holiday) h) as holidays,
    (select json_object_agg(key, value) from setting where key in ('params', 'thr')) as settings,
    (select max(started_at) from bot_run where kind = 'rates' and finished_at is not null) as last_rates_run`);
    return { markets: js(r.markets), sources: js(r.sources), holidays: js(r.holidays), ...mergeSettings(js(r.settings)), lastRatesRun: r.last_rates_run || null };
  }

  holidays() {
    return this.db.query<HolidayRow>(`select id, md, d::text as d, markets, note from holiday order by coalesce(md, to_char(d, 'MM-DD')), id`);
  }
  markets() { return this.db.query<Market>(`select id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule, aliases from market where active order by ord`); }
  market(id: unknown) { return one<Market>(this.db, `select id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule, aliases, active from market where id = $1`, [id]); }
  async marketIds() { return (await this.db.query<{ id: string }>('select id from market where active')).map(r => r.id); }

  /* ---------- Quản trị › Thị trường ---------- */
  /** Cả thị trường đã xoá (để khôi phục), kèm số ngày có tỷ giá và các nguồn. */
  allMarkets() {
    return this.db.query<Market & { n: number; d1: string | null }>(`select m.id, m.ord, m.name, m.cur, m.dec, m.tz, m.i, m.pi, m.intra, m.intra_note, m.has_free, m.rule, m.aliases, m.active,
      (select count(*)::int from rate r where r.market_id = m.id) as n, (select max(d)::text from rate r where r.market_id = m.id) as d1
      from market m order by m.active desc, m.ord`);
  }
  async nextOrd() { return Number((await one<{ n: number }>(this.db, 'select coalesce(max(ord), 0) + 1 as n from market'))!.n); }
  async insertMarket(m: Market) {
    await this.db.query(`insert into market(id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule, aliases) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [m.id, m.ord, m.name, m.cur, m.dec, m.tz, m.i, m.pi, m.intra, m.intra_note, m.has_free, m.rule, m.aliases || '']);
  }
  async updateMarket(m: Market & { active: boolean }) {
    await this.db.query(`update market set ord=$2, name=$3, cur=$4, dec=$5, tz=$6, i=$7, pi=$8, intra=$9, intra_note=$10, has_free=$11, rule=$12, aliases=$13, active=$14 where id=$1`,
      [m.id, m.ord, m.name, m.cur, m.dec, m.tz, m.i, m.pi, m.intra, m.intra_note, m.has_free, m.rule, m.aliases || '', m.active]);
  }
  /** Thêm nguồn nhập tay cho thị trường mới (hoặc khi bật giá tự do); chọn bộ đọc ở Quản trị › Nguồn. Có rồi thì bỏ qua. */
  async ensureSource(id: string, market_id: string, kind: 'listed' | 'free') {
    await this.db.query(`insert into source(id, market_id, kind, name, url, lvl, reader, rule, run_at, lag, retry, gap, fallback)
      values ($1, $2, $3, 'Nhập tay', '', 'Nhập tay', 'manual', null, '16:00', 0, 3, 10, 'Nhập tay') on conflict (id) do nothing`, [id, market_id, kind]);
  }
  async hasSource(market_id: string, kind: 'listed' | 'free') { return !!(await one(this.db, 'select 1 as x from source where market_id = $1 and kind = $2', [market_id, kind])); }

  async addHoliday(md: string | null, d: string | null, markets: string[], note: string) {
    return (await one<{ id: number }>(this.db, `insert into holiday(md, d, markets, note) values ($1, $2, $3, $4) returning id`, [md, d, markets, note]))!;
  }
  deleteHoliday(id: number) {
    return one<{ md: string | null; d: string | null; note: string }>(this.db, `delete from holiday where id = $1 returning md, d::text as d, note`, [id]);
  }

  /** Dữ liệu khởi tạo, chạy trong giao dịch có khoá của bước chuẩn bị CSDL. Chỉ chèn khi bảng còn trống. */
  async seed(t: Executor) {
    if ((await t.query('select 1 as x from market limit 1')).length) return;
    for (const m of MARKETS) {
      await t.query(`insert into market(id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [m.id, m.ord, m.name, m.cur, m.dec, m.tz, m.i, m.pi, !!m.intra, m.intra_note || null, !!m.has_free, m.rule]);
    }
    for (const s of SOURCES) {
      await t.query(`insert into source(id, market_id, kind, name, url, lvl, reader, rule, run_at, run_at2, lag, retry, gap, fallback, opts) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$14,$10,$11,$12,$13,$15::text::jsonb)`,
        [s.id, s.market_id, s.kind, s.name, s.url, s.lvl, s.reader, s.rule, s.run_at, s.lag, s.retry, s.gap, s.fallback, s.run_at2, JSON.stringify(s.opts || {})]);
    }
    const all = MARKETS.map(m => m.id);
    for (const h of HOLIDAYS) await t.query('insert into holiday(md, markets, note) values ($1,$2,$3)', [h.md, h.markets === '*' ? all : h.markets, h.note]);
  }
}
