// Tham số hệ thống: MỘT chỗ duy nhất cho mọi mốc thời gian, giờ chốt, ngưỡng và danh mục.
// Giá trị lấy từ cơ sở dữ liệu (Quản trị › Tham số hệ thống) lúc mở ứng dụng; không màn nào viết cứng năm, ngày, giờ.
// Mọi kỳ (tháng, quý, năm, năm sau…) tính tương đối từ "ngày dữ liệu" = ngày làm việc gần nhất theo giờ Việt Nam.

const pad = n => String(n).padStart(2, '0');
const parseYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

export const CFG = {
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
};

export let TODAY = new Date(), Y = TODAY.getFullYear(), MO = TODAY.getMonth(), QTR = Math.floor(MO / 3), START = new Date(Y, 0, 1), PAR_FROM = null;

// Gọi một lần sau khi tải dữ liệu ban đầu từ máy chủ. ?ngay=YYYY-MM-DD xem lại một ngày cũ (chỉ đọc).
export function applyConfig(boot) {
  const p = boot.params;
  let q = null;
  try { q = parseYmd(new URLSearchParams(globalThis.location?.search || '').get('ngay')); } catch { q = null; }
  const d = q && q <= parseYmd(boot.today) ? q : parseYmd(boot.today);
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
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const dmy = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
export const dm = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const at = (d, hm) => dmy(d) + ' ' + hm;
export const setStart = d => { START = d; };
export const monthLabel = (mo, y = Y) => 'Tháng ' + (mo + 1) + '/' + y;
export const hmToMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export { parseYmd };
// thời điểm (ISO) theo giờ Việt Nam dạng dd/mm/yyyy HH:MM
export const vnTime = iso => { if (!iso) return '–'; const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map(x => [x.type, x.value])); return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`; };
export const vnHM = iso => (iso ? vnTime(iso).slice(11) : '–');

// Tên tương đối của một mốc so với ngày dữ liệu: "năm nay", "năm sau", "+2 năm"…
export const relYear = y => (y === Y ? 'năm nay' : y === Y + 1 ? 'năm sau' : (y > Y ? '+' + (y - Y) + ' năm' : 'năm ' + y));
