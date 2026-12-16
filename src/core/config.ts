// Tham số hệ thống: MỘT chỗ duy nhất cho mọi mốc thời gian, giờ chốt, ngưỡng và danh mục.
// Giá trị lấy từ cơ sở dữ liệu (Quản trị › Tham số hệ thống) lúc mở ứng dụng; không màn nào viết cứng năm, ngày, giờ.
// Mọi kỳ (tháng, quý, năm, năm sau…) tính tương đối từ "ngày dữ liệu" = ngày làm việc gần nhất theo giờ Việt Nam.

import type { Bootstrap } from '../../shared/contracts/workspace.ts';
import type { HolidayRow } from '../../shared/contracts/catalog.ts';
import type { SystemParams, Thresholds } from '../../shared/contracts/settings.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const parseYmd = (s: string | null | undefined): Date | null => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

export interface Session { k: string; time: string; label: string }
export interface AppConfig {
  asOf: Date;
  isPast?: boolean;
  sessions: Session[];
  liveRefreshMinutes: number;
  p2pSnapshot: string;
  freeReminder: string;
  historyYears: number;
  parallelFrom: string | null;
  forecast: Partial<SystemParams['forecast']> & { yearsAhead: number; chartYearsDefault: number; freeAfterMonths: number; usI: number; usPi: number };
  news: Partial<SystemParams['news']> & { lookbackHours: number; refreshMinutes: number; overviewItems: number };
  holidays: HolidayRow[];
  thr: Partial<Thresholds>;
  raw: SystemParams | null; // tham số nguyên bản từ máy chủ, dùng cho màn Quản trị › Tham số hệ thống
  ui: UiConfig;
}
/** Giao diện theo độ rộng màn hình (px). Mọi màn đọc từ đây qua useMedia/useMobile, không viết điểm chuyển rải rác. */
export interface UiConfig {
  /** từ đây trở xuống: điện thoại (menu ẩn, bảng chuyển thành thẻ) */
  mobileMax: number;
  /** từ mobileMax+1 đến đây: máy tính bảng */
  tabletMax: number;
  /** dưới mức này menu trái tự thu gọn để bảng điện đủ cột (laptop 1366, 1440) */
  menuCollapseMax: number;
  /** chiều cao tối đa của biểu đồ lớn trên điện thoại */
  chartHeightMobile: number;
}

export const CFG: AppConfig = {
  asOf: new Date(),
  sessions: [],
  liveRefreshMinutes: 10,
  p2pSnapshot: '23:59',
  freeReminder: '16:00',
  historyYears: 11,
  parallelFrom: null,
  forecast: { yearsAhead: 4, chartYearsDefault: 1, freeAfterMonths: 3, usI: 0.04, usPi: 0.028 },
  news: { lookbackHours: 72, refreshMinutes: 30, overviewItems: 5 },
  holidays: [],
  thr: {},
  raw: null, // tham số nguyên bản từ máy chủ, dùng cho màn Quản trị › Tham số hệ thống
  ui: { mobileMax: 767, tabletMax: 1199, menuCollapseMax: 1499, chartHeightMobile: 300 },
};

export let TODAY = new Date(), Y = TODAY.getFullYear(), MO = TODAY.getMonth(), QTR = Math.floor(MO / 3), START = new Date(Y, 0, 1), PAR_FROM: Date | null = null;

// Gọi một lần sau khi tải dữ liệu ban đầu từ máy chủ. ?ngay=YYYY-MM-DD xem lại một ngày cũ (chỉ đọc).
export function applyConfig(boot: Bootstrap): void {
  const p = boot.params;
  let q: Date | null = null;
  try { q = parseYmd(new URLSearchParams(globalThis.location?.search || '').get('ngay')); } catch { q = null; }
  const today = parseYmd(boot.today) as Date;
  const d = q && q <= today ? q : new Date(today);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1); // ngày dữ liệu là ngày làm việc gần nhất
  CFG.asOf = d;
  CFG.isPast = !!q && ymd(d) < boot.today;
  CFG.sessions = p.sessions.map((t, i, arr) => ({ k: 's' + i, time: t, label: arr.length === 1 ? 'Phiên' : i === 0 ? 'Phiên sáng' : i === arr.length - 1 ? 'Phiên chiều' : 'Phiên ' + (i + 1) }));
  CFG.liveRefreshMinutes = p.liveRefreshMinutes;
  CFG.p2pSnapshot = p.p2pSnapshot;
  CFG.historyYears = p.historyYears;
  CFG.parallelFrom = p.parallelFrom;
  CFG.forecast = { ...p.forecast };
  CFG.news = { ...p.news };
  CFG.freeReminder = boot.thr.remind;
  CFG.thr = boot.thr;
  CFG.holidays = boot.holidays;
  CFG.raw = p;
  TODAY = CFG.asOf; Y = TODAY.getFullYear(); MO = TODAY.getMonth(); QTR = Math.floor(MO / 3);
  PAR_FROM = parseYmd(p.parallelFrom);
}

export const QN = ['I', 'II', 'III', 'IV'];
export const ymd = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const dmy = (d: Date) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
export const dm = (d: Date) => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const at = (d: Date, hm: string) => dmy(d) + ' ' + hm;
export const setStart = (d: Date) => { START = d; };
export const monthLabel = (mo: number, y = Y) => 'Tháng ' + (mo + 1) + '/' + y;
export const hmToMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export { parseYmd };
// thời điểm (ISO) theo giờ Việt Nam dạng dd/mm/yyyy HH:MM
export const vnTime = (iso: string | number | Date | null | undefined) => { if (!iso) return '–'; const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map(x => [x.type, x.value])); return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`; };
export const vnHM = (iso: string | null | undefined) => (iso ? vnTime(iso).slice(11) : '–');

// Tên tương đối của một mốc so với ngày dữ liệu: "năm nay", "năm sau", "+2 năm"…
export const relYear = (y: number) => (y === Y ? 'năm nay' : y === Y + 1 ? 'năm sau' : (y > Y ? '+' + (y - Y) + ' năm' : 'năm ' + y));
