// Dữ liệu khởi tạo: danh mục thị trường, nguồn, ngày nghỉ, tham số mặc định và tài khoản quản trị đầu tiên.
// Chỉ chèn khi bảng còn trống; chạy lại nhiều lần không ghi đè chỉnh sửa của Quản trị.
import { q, one, tx } from './db.js';
import { hashPassword } from './auth.js';

export const MARKETS = [
  { id: 'vn', ord: 1, name: 'Việt Nam', cur: 'VND', dec: 0, tz: 'Asia/Ho_Chi_Minh', i: 0.045, pi: 0.035, intra: true, intra_note: 'Vietcombank cập nhật nhiều lần trong ngày', rule: 'Mua = Mua chuyển khoản, Bán = Bán' },
  { id: 'la', ord: 2, name: 'Lào', cur: 'LAK', dec: 0, tz: 'Asia/Vientiane', i: 0.12, pi: 0.09, intra: true, intra_note: 'BCEL cập nhật nhiều lần trong ngày', has_free: true, rule: 'Mua = cột BILL, Bán = Sell Rates' },
  { id: 'pe', ord: 3, name: 'Peru', cur: 'PEN', dec: 3, tz: 'America/Lima', i: 0.045, pi: 0.025, rule: 'Một giá mua, một giá bán' },
  { id: 'bi', ord: 4, name: 'Burundi', cur: 'BIF', dec: 1, tz: 'Africa/Bujumbura', i: 0.12, pi: 0.2, has_free: true, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'tz', ord: 5, name: 'Tanzania', cur: 'TZS', dec: 0, tz: 'Africa/Dar_es_Salaam', i: 0.06, pi: 0.04, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'ht', ord: 6, name: 'Haiti', cur: 'HTG', dec: 2, tz: 'America/Port-au-Prince', i: 0.1, pi: 0.25, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'mz', ord: 7, name: 'Mozambique', cur: 'MZN', dec: 2, tz: 'Africa/Maputo', i: 0.1, pi: 0.04, intra: true, intra_note: 'Banco de Moçambique công bố giá tham chiếu nhiều lần mỗi ngày', has_free: true, rule: 'Chờ P.ĐTTC chốt' },
  { id: 'mm', ord: 8, name: 'Myanmar', cur: 'MMK', dec: 0, tz: 'Asia/Yangon', i: 0.1, pi: 0.2, has_free: true, rule: 'Một giá (mua = bán = trung bình)' },
  { id: 'do', ord: 9, name: 'CH Dominica', cur: 'DOP', dec: 2, tz: 'America/Santo_Domingo', i: 0.06, pi: 0.04, rule: 'Chờ P.ĐTTC chốt' },
];

const S = (id, market_id, kind, name, url, lvl, reader, run_at, extra = {}) => ({ id, market_id, kind, name, url, lvl, reader, run_at, lag: 0, retry: 3, gap: 10, fallback: 'Nhập tay hằng ngày', rule: null, ...extra });
export const SOURCES = [
  S('vn', 'vn', 'listed', 'Vietcombank', 'vietcombank.com.vn', 'API', 'vcb', '16:00', { rule: 'Mua = Mua chuyển khoản, Bán = Bán' }),
  S('la', 'la', 'listed', 'BCEL', 'bcel.com.la', 'Đọc trang web', 'bcel', '16:30', { rule: 'Mua = cột BILL, Bán = Sell Rates' }),
  S('pe', 'pe', 'listed', 'SUNAT', 'sunat.gob.pe', 'Đọc trang web', 'sunat', '09:00', { lag: 1, rule: 'Một giá mua, một giá bán' }),
  S('bi', 'bi', 'listed', 'BRB', 'brb.bi', 'Đọc trang web', 'brb', '15:00'),
  S('tz', 'tz', 'listed', 'NMB', 'nmbbank.co.tz', 'Đọc trang web', 'nmb', '15:00', { rule: 'Giá chuyển khoản (non cash)' }),
  S('ht', 'ht', 'listed', 'Unibank', 'unibankhaiti.com', 'Đọc trang web', 'unibank', '08:00'),
  S('mz', 'mz', 'listed', 'Banco de Moçambique', 'bancomoc.mz', 'API', 'bancomoc', '15:00'),
  S('mm', 'mm', 'listed', 'NH Trung ương Myanmar', 'forex.cbm.gov.mm', 'API', 'cbm', '14:00', { rule: 'Một giá (mua = bán = trung bình)' }),
  S('do', 'do', 'listed', 'Banco Central RD', 'bancentral.gov.do', 'Đọc trang web', 'bcrd', '17:00'),
  S('la-f', 'la', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT' }),
  S('bi-f', 'bi', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT' }),
  S('mz-f', 'mz', 'free', 'Binance P2P', 'p2p.binance.com', 'API', 'binance', '10:00', { fallback: 'Nhập tay', rule: 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT' }),
  S('mm-f', 'mm', 'free', 'Nhập tay', 'myanmarmarketprice.com', 'Nhập tay', 'manual', '16:00', { fallback: 'Nhập tay', rule: 'Chờ khảo sát nguồn, tạm nhập tay' }),
];

export const HOLIDAYS = [
  { md: '01-01', markets: '*', note: 'Năm mới' },
  { md: '12-02', markets: ['la'], note: 'Quốc khánh Lào' },
  { md: '12-09', markets: ['tz'], note: 'Ngày độc lập Tanzania' },
  { md: '12-25', markets: ['pe', 'bi', 'tz', 'ht', 'mz', 'do'], note: 'Giáng sinh' },
];

// Tham số hệ thống mặc định: mọi giờ chốt, chu kỳ, ngưỡng nằm ở đây và chỉnh được ở khu Quản trị.
export const DEFAULT_PARAMS = {
  sessions: ['11:30', '16:30'],
  p2pSnapshot: '23:59',
  liveRefreshMinutes: 10,
  historyYears: 11,
  bootYears: 2, // số năm gần nhất tải ngay khi mở ứng dụng; phần cũ hơn chỉ tải khi mở Biểu đồ, Báo cáo, Dự báo hoặc khi rảnh
  parallelFrom: null, // ngày bắt đầu chạy song song bot với nhập tay (ĐX2); trống là chưa chạy song song
  forecast: { yearsAhead: 4, chartYearsDefault: 1, freeAfterMonths: 3, minPoints: 60, usI: 0.04, usPi: 0.028 }, // usI, usPi: giả định lãi suất, lạm phát USD cho mô hình ngang giá
  news: { lookbackHours: 72, refreshMinutes: 30, overviewItems: 5, botMinutes: 30, keepDays: 90 },
  bot: { tickMinutes: 10, lastSessionGraceMinutes: 60, keepResultDays: 60 },
  auth: { sessionHours: 10, maxFailed: 5, lockMinutes: 15, minPasswordLength: 10 },
};
export const DEFAULT_THR = { planWarn: 2, planBad: 5, day: 2, mape: 5, match: 0.01, remind: '16:00', ch: ['app'], to: [] };

export async function seed() {
  // cả khối chạy trong một giao dịch có khoá, để hai hàm khởi động cùng lúc trên CSDL mới không chèn trùng danh mục
  await tx(async t => {
    await t.query('select pg_advisory_xact_lock(7270012)');
    if (!(await t.query('select 1 as x from market limit 1')).length) {
      for (const m of MARKETS) {
        await t.query(`insert into market(id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [m.id, m.ord, m.name, m.cur, m.dec, m.tz, m.i, m.pi, !!m.intra, m.intra_note || null, !!m.has_free, m.rule]);
      }
      for (const s of SOURCES) {
        await t.query(`insert into source(id, market_id, kind, name, url, lvl, reader, rule, run_at, lag, retry, gap, fallback) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [s.id, s.market_id, s.kind, s.name, s.url, s.lvl, s.reader, s.rule, s.run_at, s.lag, s.retry, s.gap, s.fallback]);
      }
      const all = MARKETS.map(m => m.id);
      for (const h of HOLIDAYS) await t.query('insert into holiday(md, markets, note) values ($1,$2,$3)', [h.md, h.markets === '*' ? all : h.markets, h.note]);
    }
    await t.query(`insert into setting(key, value) values ('params', $1::text::jsonb) on conflict (key) do nothing`, [JSON.stringify(DEFAULT_PARAMS)]);
    await t.query(`insert into setting(key, value) values ('thr', $1::text::jsonb) on conflict (key) do nothing`, [JSON.stringify(DEFAULT_THR)]);
  });
  await ensureAdmin();
}

// Tài khoản quản trị đầu tiên lấy từ biến môi trường ADMIN_EMAIL, ADMIN_PASSWORD (đặt trên Vercel, không nằm trong mã).
// Lần đăng nhập đầu bắt buộc đổi mật khẩu.
export async function ensureAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD || '';
  if (!email || !pw) return;
  if (await one(`select 1 as x from app_user where role = 'admin' limit 1`)) return;
  await q(`insert into app_user(email, name, unit, role, pw_hash, must_change) values ($1, $2, $3, 'admin', $4, true) on conflict (email) do nothing`,
    [email, process.env.ADMIN_NAME || 'Quản trị hệ thống', process.env.ADMIN_UNIT || 'P.KTCN', await hashPassword(pw)]);
}
