// Đọc tham số hệ thống và ngưỡng cảnh báo từ cơ sở dữ liệu, gộp với giá trị mặc định để thiếu khoá vẫn chạy.
import { q } from './db.js';
import { DEFAULT_PARAMS, DEFAULT_THR } from './seed.js';

const merge = (a, b) => {
  const o = { ...a };
  for (const k in b || {}) o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};
export async function getSettings() {
  const rows = await q(`select key, value from setting where key in ('params', 'thr')`);
  const v = Object.fromEntries(rows.map(r => [r.key, typeof r.value === 'string' ? JSON.parse(r.value) : r.value]));
  return { params: merge(DEFAULT_PARAMS, v.params), thr: merge(DEFAULT_THR, v.thr) };
}
export async function getHolidays() {
  return q(`select id, md, d::text as d, markets, note from holiday order by coalesce(md, to_char(d, 'MM-DD')), id`);
}
