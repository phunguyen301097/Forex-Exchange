// Quy tắc chuẩn bị số cho dự báo (thuần, không cần CSDL).
import { addDaysYmd, isWeekendYmd } from '../../../kernel/time.js';

/** Số dự báo cuối tháng theo thị trường: { vn: { '2027-01': 26500, … } }. */
export type ForecastVals = Record<string, Record<string, number>>;

/** Chuỗi trung bình theo phiên (thứ Hai–thứ Sáu) tới hôm nay; ngày nghỉ lấy số ngày gần nhất trước đó (QT06). */
export function dailySeries(rows: { d: string; mid: number }[], today: string) {
  if (!rows.length) return { dates: [] as number[], vals: [] as number[] };
  const by = new Map(rows.map(r => [r.d, r.mid]));
  const dates: number[] = [], vals: number[] = [];
  let last: number | null = null;
  for (let d = rows[0].d; d <= today; d = addDaysYmd(d, 1)) {
    if (by.has(d)) last = by.get(d)!;
    if (isWeekendYmd(d) || last == null) continue;
    const [y, m, dd] = d.split('-').map(Number);
    dates.push(new Date(y, m - 1, dd).getTime());
    vals.push(last);
  }
  return { dates, vals };
}

/** Số dự báo cuối các tháng (mốc 'month' của kết quả dự báo), khoá theo YYYY-MM. */
export function monthEnds(hz: { t: number; ens: number; kinds: string[] }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const z of hz.filter(z => z.kinds.includes('month'))) { const d = new Date(z.t); out[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] = z.ens; }
  return out;
}

/** Số chốt tay do trình duyệt gửi: chỉ giữ thị trường có thật, khoá YYYY-MM và số dương. */
export function cleanLockVals(vals: Record<string, unknown>, marketIds: Set<string>): ForecastVals {
  const clean: ForecastVals = {};
  for (const [mk, mv] of Object.entries(vals)) {
    if (!marketIds.has(mk) || typeof mv !== 'object' || mv == null) continue;
    clean[mk] = {};
    for (const [k, v] of Object.entries(mv)) if (/^\d{4}-\d{2}$/.test(k) && Number(v) > 0) clean[mk][k] = Number(v);
  }
  return clean;
}
