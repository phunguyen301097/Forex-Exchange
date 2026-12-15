// Ngày giờ theo múi giờ của từng thị trường. Không viết cứng ngày, năm: mọi mốc tính từ đồng hồ máy chủ.
export const VN_TZ = 'Asia/Ho_Chi_Minh';

const fmtCache = new Map();
function parts(tz, d) {
  if (!fmtCache.has(tz)) fmtCache.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }));
  const o = {};
  for (const p of fmtCache.get(tz).formatToParts(d)) o[p.type] = p.value;
  if (o.hour === '24') o.hour = '00';
  return o;
}
export const localDate = (tz, d = new Date()) => { const p = parts(tz, d); return `${p.year}-${p.month}-${p.day}`; };
export const localHM = (tz, d = new Date()) => { const p = parts(tz, d); return `${p.hour}:${p.minute}`; };
export const hmToMin = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
export const isWeekendYmd = ymd => { const w = new Date(ymd + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; };
export const addDaysYmd = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const ymdOf = v => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

// Ngày nghỉ: md (tháng-ngày, lặp lại hằng năm) hoặc d (một ngày cụ thể).
export function isHoliday(holidays, marketId, ymd) {
  return holidays.some(h => (h.md ? ymd.slice(5) === h.md : ymdOf(h.d) === ymd) && h.markets.includes(marketId));
}
export const isWorkday = (holidays, marketId, ymd) => !isWeekendYmd(ymd) && !isHoliday(holidays, marketId, ymd);
// Ngày làm việc gần nhất của thị trường tính lùi từ ngày ymd (gồm cả ymd)
export function lastWorkday(holidays, marketId, ymd) {
  let d = ymd;
  for (let k = 0; k < 15 && !isWorkday(holidays, marketId, d); k++) d = addDaysYmd(d, -1);
  return d;
}
