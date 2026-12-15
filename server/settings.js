// Đọc tham số hệ thống và ngưỡng cảnh báo từ cơ sở dữ liệu, gộp với giá trị mặc định để thiếu khoá vẫn chạy.
import { q } from './db.js';
import { DEFAULT_PARAMS, DEFAULT_THR } from './seed.js';

const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};
const js = v => (typeof v === 'string' ? JSON.parse(v) : v);
const mergeSettings = v => ({ params: merge(DEFAULT_PARAMS, js(v?.params)), thr: merge(DEFAULT_THR, js(v?.thr)) });
export async function getSettings() {
  const rows = await q(`select key, value from setting where key in ('params', 'thr')`);
  return mergeSettings(Object.fromEntries(rows.map(r => [r.key, r.value])));
}

// Danh mục dùng chung cho bảng điện và dữ liệu ban đầu, gộp trong MỘT câu truy vấn không tham số (một lượt đi về tới CSDL):
// thị trường, nguồn, ngày nghỉ, tham số, ngưỡng, lần chạy bot tỷ giá gần nhất.
export async function catalog() {
  const [r] = await q(`select
    (select coalesce(json_agg(m order by m.ord), '[]') from (select id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule from market) m) as markets,
    (select coalesce(json_agg(s order by s.market_id, s.kind), '[]') from (select id, market_id, kind, name, url, lvl, rule, run_at, lag, retry, gap, fallback, enabled, reader, reader = 'manual' as manual from source) s) as sources,
    (select coalesce(json_agg(h order by coalesce(h.md, substr(h.d, 6, 5)), h.id), '[]') from (select id, md, d::text as d, markets, note from holiday) h) as holidays,
    (select json_object_agg(key, value) from setting where key in ('params', 'thr')) as settings,
    (select max(started_at) from bot_run where kind = 'rates' and finished_at is not null) as last_rates_run`);
  return { markets: js(r.markets), sources: js(r.sources), holidays: js(r.holidays), ...mergeSettings(js(r.settings)), lastRatesRun: r.last_rates_run || null };
}
export async function getHolidays() {
  return q(`select id, md, d::text as d, markets, note from holiday order by coalesce(md, to_char(d, 'MM-DD')), id`);
}
