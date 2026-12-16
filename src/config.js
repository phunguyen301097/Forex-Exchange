// Tham số hệ thống: MỘT chỗ duy nhất cho mọi mốc thời gian, giờ chốt, ngưỡng và danh mục.
// Không màn nào viết cứng năm, ngày, giờ. Mọi kỳ (tháng, quý, năm, năm sau…) tính tương đối từ "ngày dữ liệu".
// Giai đoạn 2: các giá trị này lưu trong cơ sở dữ liệu và chỉnh ở Quản trị › Tham số hệ thống, không cần sửa mã.

const pad = n => String(n).padStart(2, '0');
const parseYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

// Ngày dữ liệu. Hệ thống thật: ngày hôm nay. Bản demo: ngày cuối của bộ dữ liệu mẫu.
// Có thể xem thử một ngày khác bằng ?ngay=YYYY-MM-DD trên đường dẫn (chỉ trong demo).
const DEMO_AS_OF = '2026-12-11';
function pickAsOf() {
  let q = null;
  try { q = parseYmd(new URLSearchParams(globalThis.location?.search || '').get('ngay')); } catch { q = null; }
  const d = q || parseYmd(DEMO_AS_OF);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1); // ngày dữ liệu là ngày làm việc gần nhất
  return d;
}

export const CFG = {
  asOf: pickAsOf(),
  asOfIsDemo: true, // true: ngày cố định của dữ liệu mẫu; hệ thống thật đặt false để dùng ngày hôm nay
  historyYears: 11, // số năm dữ liệu lịch sử nạp ban đầu (tính lùi từ đầu năm của ngày dữ liệu)
  autoDaysAgo: 5, // demo: bot bắt đầu lấy số tự động trước ngày dữ liệu bao nhiêu ngày (hệ thống thật là một ngày cụ thể lưu trong CSDL)
  parallelFromDay: 1, // chạy song song bot với nhập tay từ ngày này của tháng hiện tại đến ngày dữ liệu

  // Giờ chốt số trên Bảng điện, theo giờ địa phương của từng nước (giả định D2, chờ P.ĐTTC xác nhận)
  sessions: [
    { k: 'am', time: '11:30', label: 'Phiên sáng' },
    { k: 'pm', time: '16:30', label: 'Phiên chiều' },
  ],
  liveRefreshMinutes: 10, // Bảng điện chế độ số thật: tự đọc lại nguồn sau số phút này (máy chủ giữ kết quả 10 phút)
  p2pSnapshot: '23:59', // giờ chụp giá Binance P2P cuối ngày, giờ nước sở tại (giả định D3)
  freeReminder: '16:00', // giờ nhắc nhập tay giá tự do còn thiếu

  forecast: {
    yearsAhead: 4, // mốc cuối năm xa nhất = năm hiện tại + số này
    chartYearsDefault: 1, // biểu đồ dự báo mặc định vẽ đến cuối năm hiện tại + số này
    freeAfterMonths: 3, // dự báo giá tự do sau khi đã thu đủ số tháng này (giả định D4)
    autoLock: 'month-start', // tự chốt một phiên bản kế hoạch dự báo vào đầu mỗi tháng
  },

  // Ngày nghỉ lặp lại hằng năm (tháng-ngày). Ngày nghỉ theo âm lịch (Tết…) nhập theo từng năm ở Quản trị.
  holidays: [
    { md: '01-01', m: '*', n: 'Năm mới' },
    { md: '12-02', m: ['la'], n: 'Quốc khánh Lào' },
    { md: '12-09', m: ['tz'], n: 'Ngày độc lập Tanzania' },
    { md: '12-25', m: ['pe', 'bi', 'tz', 'ht', 'mz', 'do'], n: 'Giáng sinh' },
    { md: '12-31', m: ['vn'], n: 'Nghỉ cuối năm (giả định)' },
  ],

  // Tin tức (mục G5.5): bot đọc GDELT và trang NHTW. Máy chủ giữ kết quả 15 phút để không gọi nguồn dày.
  news: {
    lookbackHours: 72, // lấy tin trong số giờ gần nhất
    refreshMinutes: 30, // trang đang mở tự đọc lại sau số phút này
    overviewItems: 5, // số tin hiện ở Tổng quan; xem hết ở trang Tin tức
  },

  // Giao diện theo độ rộng màn hình (px). Mọi màn đọc từ đây, không viết điểm chuyển rải rác.
  ui: {
    mobileMax: 767, // từ đây trở xuống: điện thoại (menu ẩn, bảng chuyển thành thẻ)
    tabletMax: 1199, // từ mobileMax+1 đến đây: máy tính bảng
    menuCollapseMax: 1499, // dưới mức này menu trái tự thu gọn để bảng điện đủ cột (laptop 1366, 1440)
    chartHeightMobile: 300, // chiều cao biểu đồ lớn trên điện thoại
  },

  // Ngưỡng cảnh báo mặc định (Quản trị › Ngưỡng cảnh báo sửa được ngay trong demo)
  thr: { planWarn: 2, planBad: 5, day: 2, long: 5, mape: 5, match: 0.01, retry: 3, gap: 10, alertMin: 30 },
};

// Demo: Quản trị › Tham số hệ thống lưu thay đổi vào trình duyệt (localStorage) rồi tải lại trang.
// Chỉ nhận đúng các khoá và kiểu dữ liệu dưới đây; giá trị sai bị bỏ qua.
export const CFG_KEY = 'vtg-tham-so';
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
try {
  const o = JSON.parse(globalThis.localStorage?.getItem(CFG_KEY) || 'null');
  if (o && typeof o === 'object') {
    const dt = parseYmd(o.asOf);
    if (dt && !new URLSearchParams(globalThis.location?.search || '').get('ngay')) { while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() - 1); CFG.asOf = dt; }
    if (Array.isArray(o.sessions) && o.sessions.length >= 1 && o.sessions.length <= 4 && o.sessions.every(t => HM.test(t)))
      CFG.sessions = [...o.sessions].sort().map((t, i, arr) => ({ k: 's' + i, time: t, label: arr.length === 1 ? 'Phiên' : i === 0 ? 'Phiên sáng' : i === arr.length - 1 ? 'Phiên chiều' : 'Phiên ' + (i + 1) }));
    if (HM.test(o.p2pSnapshot)) CFG.p2pSnapshot = o.p2pSnapshot;
    const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
    if (int(o.yearsAhead, 1, 10)) CFG.forecast.yearsAhead = o.yearsAhead;
    if (int(o.chartYearsDefault, 0, 10)) CFG.forecast.chartYearsDefault = Math.min(o.chartYearsDefault, CFG.forecast.yearsAhead);
    if (int(o.freeAfterMonths, 1, 24)) CFG.forecast.freeAfterMonths = o.freeAfterMonths;
    if (int(o.historyYears, 3, 30)) CFG.historyYears = o.historyYears;
    if (int(o.liveRefresh, 5, 120)) CFG.liveRefreshMinutes = o.liveRefresh;
    if (int(o.newsHours, 6, 168)) CFG.news.lookbackHours = o.newsHours;
    if (int(o.newsRefresh, 15, 240)) CFG.news.refreshMinutes = o.newsRefresh;
  }
} catch { /* bỏ qua cấu hình hỏng */ }
export const CFG_DEFAULT = { asOf: DEMO_AS_OF, sessions: ['11:30', '16:30'], p2pSnapshot: '23:59', yearsAhead: 4, chartYearsDefault: 1, freeAfterMonths: 3, historyYears: 11, newsHours: 72, newsRefresh: 30, liveRefresh: 10 };

// Các kỳ tính từ ngày dữ liệu. Mọi màn dùng các giá trị này, không dùng số năm, số tháng viết tay.
export const TODAY = CFG.asOf;
export const Y = TODAY.getFullYear(); // năm hiện tại
export const MO = TODAY.getMonth(); // tháng hiện tại (0–11)
export const QTR = Math.floor(MO / 3); // quý hiện tại (0–3)
export const QN = ['I', 'II', 'III', 'IV'];
export const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const dmy = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
export const dm = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// ngày làm việc trước ngày dữ liệu n phiên, dạng dd/mm/yyyy (dùng cho nhật ký mẫu)
export const daysAgo = n => { const x = new Date(TODAY); let k = 0; while (k < n) { x.setDate(x.getDate() - 1); if (x.getDay() !== 0 && x.getDay() !== 6) k++; } return x; };
export const at = (d, hm) => dmy(d) + ' ' + hm;
export const START = new Date(Y - CFG.historyYears + 1, 0, 1);
export const AUTO_FROM = addDays(TODAY, -CFG.autoDaysAgo);
export const PAR_FROM = new Date(Y, MO, CFG.parallelFromDay);
export const monthLabel = (mo, y = Y) => 'Tháng ' + (mo + 1) + '/' + y;
export const hmToMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

// Tên tương đối của một mốc so với ngày dữ liệu: "năm nay", "năm sau", "+2 năm"…
export const relYear = y => (y === Y ? 'năm nay' : y === Y + 1 ? 'năm sau' : (y > Y ? '+' + (y - Y) + ' năm' : 'năm ' + y));
