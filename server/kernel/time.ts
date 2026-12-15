// Ngày giờ theo múi giờ của từng thị trường. Không viết cứng ngày, năm: mọi mốc tính từ đồng hồ máy chủ.
export const VN_TZ = 'Asia/Ho_Chi_Minh';

export interface Holiday { id?: number; md: string | null; d: string | null; markets: string[]; note?: string }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function parts(tz: string, d: Date) {
  if (!fmtCache.has(tz)) fmtCache.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }));
  const o: Record<string, string> = {};
  for (const p of fmtCache.get(tz)!.formatToParts(d)) o[p.type] = p.value;
  if (o.hour === '24') o.hour = '00';
  return o;
}
export const localDate = (tz: string, d = new Date()) => { const p = parts(tz, d); return `${p.year}-${p.month}-${p.day}`; };
export const localHM = (tz: string, d = new Date()) => { const p = parts(tz, d); return `${p.hour}:${p.minute}`; };
export const hmToMin = (s: string) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
export const isWeekendYmd = (ymd: string) => { const w = new Date(ymd + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6; };
export const addDaysYmd = (ymd: string, n: number) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const ymdOf = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
export const dmyOf = (ymd: string) => ymd.split('-').reverse().join('/');

// Ngày nghỉ: md (tháng-ngày, lặp lại hằng năm) hoặc d (một ngày cụ thể).
export function isHoliday(holidays: Holiday[], marketId: string, ymd: string) {
  return holidays.some(h => (h.md ? ymd.slice(5) === h.md : ymdOf(h.d) === ymd) && h.markets.includes(marketId));
}
export const isWorkday = (holidays: Holiday[], marketId: string, ymd: string) => !isWeekendYmd(ymd) && !isHoliday(holidays, marketId, ymd);
// Ngày làm việc gần nhất của thị trường tính lùi từ ngày ymd (gồm cả ymd)
export function lastWorkday(holidays: Holiday[], marketId: string, ymd: string) {
  let d = ymd;
  for (let k = 0; k < 15 && !isWorkday(holidays, marketId, d); k++) d = addDaysYmd(d, -1);
  return d;
}

// Giờ địa phương (ymd, HH:MM) của múi giờ tz đổi sang thời điểm UTC
export function zonedInstant(ymd: string, hm: string, tz: string) {
  const [y, mo, d] = ymd.split('-').map(Number), [h, mi] = hm.split(':').map(Number);
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let k = 0; k < 2; k++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    t += Date.UTC(y, mo - 1, d, h, mi) - asUtc;
  }
  return new Date(t);
}

export const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const minutesAgo = (iso: unknown) => (Date.now() - new Date(iso as string).getTime()) / 60000;
