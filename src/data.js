// Dữ liệu mẫu giả lập cho bản demo. Không phải tỷ giá thật.
// Mọi mốc thời gian lấy từ config.js (ngày dữ liệu, năm, tháng hiện tại), không viết cứng.
import { CFG, TODAY, START, Y, MO, AUTO_FROM, PAR_FROM, ymd, dmy, dm, at, daysAgo, monthLabel, hmToMin } from './config.js';
export { TODAY, START, Y, MO } from './config.js';
export const p2 = n => String(n).padStart(2, '0');
export const fmt = (v, d = 0) => (v == null || isNaN(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (v, d = 2) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : '') + fmt(v, d) + '%');
export const dstr = t => p2(t.getDate()) + '/' + p2(t.getMonth() + 1) + '/' + t.getFullYear();
export const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const lvl = v => { const a = Math.abs(v); return a >= 5 ? 'bad' : a >= 2 ? 'warn' : 'ok'; };
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const R = rng(20261211); // hạt giống cố định để dữ liệu mẫu lần nào cũng như nhau
export const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
export const nowHM = () => { const d = new Date(); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
export const nowHMS = () => { const d = new Date(); return nowHM() + ':' + p2(d.getSeconds()); };

export const D = []; for (let d = new Date(START); d <= TODAY; d.setDate(d.getDate() + 1)) D.push(new Date(d));
export const N = D.length, L = N - 1;
export const dayIdx = (y, m, d) => Math.round((new Date(y, m, d) - START) / 864e5);
// ngày bắt đầu lấy số tự động (trước đó là số lịch sử nạp một lần)
export const I0612 = Math.max(1, Math.round((AUTO_FROM - START) / 864e5));
export const AUTO_FROM_S = dmy(AUTO_FROM), HIST_TO_S = dmy(new Date(AUTO_FROM.getTime() - 864e5));
export const isWk = i => { const w = D[i].getDay(); return w === 0 || w === 6; };

export const M = [
  { id: 'vn', name: 'Việt Nam', cur: 'VND', src: 'Vietcombank', url: 'portal.vietcombank.com.vn', rate: 26215, sp: 240, g: .025, vol: .0018, dec: 0, plan: 26050, lvl: 'API', intra: 'Vietcombank cập nhật nhiều lần trong ngày', rule: 'Mua = Mua chuyển khoản, Bán = Bán', lag: 0, run: '16:00', tz: 'GMT+7', i: .045, pi: .035 },
  { id: 'la', name: 'Lào', cur: 'LAK', src: 'BCEL', url: 'bcel.com.la', rate: 21650, sp: 140, g: .07, vol: .0025, dec: 0, plan: 21300, free: 22480, lvl: 'Đọc trang web', intra: 'BCEL cập nhật nhiều lần trong ngày', rule: 'Mua = cột BILL, Bán = Sell Rates', lag: 0, run: '16:30', tz: 'GMT+7', i: .12, pi: .09 },
  { id: 'pe', name: 'Peru', cur: 'PEN', src: 'SUNAT', url: 'sunat.gob.pe', rate: 3.7465, sp: .009, g: 0, vol: .003, dec: 3, plan: 3.78, lvl: 'Đọc trang web', rule: 'Một giá mua, một giá bán', lag: 1, run: '09:00', pub: '09:10', tz: 'GMT−5', i: .045, pi: .025 },
  { id: 'bi', name: 'Burundi', cur: 'BIF', src: 'BRB', url: 'brb.bi', rate: 2978.5, sp: 12, g: .07, vol: .0015, dec: 1, plan: 2950, free: 7380, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+2', i: .12, pi: .2 },
  { id: 'tz', name: 'Tanzania', cur: 'TZS', src: 'NMB', url: 'nmbbank.co.tz', intraTest: true, rate: 2452, sp: 50, g: .04, vol: .0025, dec: 0, plan: 2520, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+3', i: .06, pi: .04 },
  { id: 'ht', name: 'Haiti', cur: 'HTG', src: 'Unibank', url: 'unibankhaiti.com', intraTest: true, rate: 131.2, sp: 3.5, g: .06, vol: .0025, dec: 2, plan: 132.5, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '08:00', pub: '08:42', tz: 'GMT−5', i: .1, pi: .25 },
  { id: 'mz', name: 'Mozambique', cur: 'MZN', src: 'Banco de Moçambique', url: 'bancomoc.mz', intra: 'Banco de Moçambique công bố giá tham chiếu 3 lần mỗi ngày (9:30, 12:30, 15:30)', rate: 63.92, sp: .64, g: .03, vol: .001, dec: 2, plan: 64.1, free: 68.9, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+2', i: .1, pi: .04 },
  { id: 'mm', name: 'Myanmar', cur: 'MMK', src: 'NH Trung ương Myanmar', url: 'cbm.gov.mm', rate: 2100, sp: 0, g: .08, vol: .0004, dec: 0, plan: 2100, free: 4420, freeManual: true, lvl: 'Đọc trang web', rule: 'Một giá (mua = bán = trung bình)', lag: 0, run: '14:00', tz: 'GMT+6:30', i: .1, pi: .2 },
  { id: 'do', name: 'CH Dominica', cur: 'DOP', src: 'Banco Central', url: 'bancentral.gov.do', rate: 63.55, sp: .6, g: .045, vol: .002, dec: 2, plan: 62.8, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '17:00', tz: 'GMT−4', i: .06, pi: .04 },
];
export const MP = Object.fromEntries(M.map(m => [m.id, m]));
// Múi giờ của từng nguồn và đổi giờ địa phương sang phút theo giờ Việt Nam (GMT+7, có thể quá 24:00 = hôm sau)
export const tzOff = m => { const x = m.tz.replace('−', '-').match(/GMT([+-]\d+)(?::(\d+))?/); const h = +x[1]; return h * 60 + Math.sign(h || 1) * (+x[2] || 0); };
export const toVN = (m, local) => hmToMin(local) + 420 - tzOff(m);
// giờ nguồn thực công bố số hôm nay (mẫu): mặc định đúng giờ chạy bot, riêng vài nguồn trễ
export const pubVN = m => toVN(m, m.pub || m.run);

// QT06 – Ngày nguồn không công bố tỷ giá cuối ngày (cuối tuần, ngày lễ của nước sở tại):
// lấy bằng tỷ giá của ngày công bố gần nhất trước đó, gắn cờ "Không niêm yết".
// Đây cũng là quy ước lấy tỷ giá hạch toán của P.TCKT.
export const QT06 = 'QT06 · Ngày nguồn không công bố tỷ giá cuối ngày (cuối tuần, ngày lễ của nước sở tại) lấy bằng tỷ giá của ngày công bố gần nhất trước đó; cũng là quy ước tỷ giá hạch toán của P.TCKT.';
const M_IDS = M.map(m => m.id);
export const HOLIDAYS = [];
for (let y = START.getFullYear(); y <= Y + CFG.forecast.yearsAhead + 1; y++) CFG.holidays.forEach(h => HOLIDAYS.push({ d: y + '-' + h.md, m: h.m === '*' ? M_IDS : h.m, n: h.n }));
// ngày nghỉ quanh ngày dữ liệu, cho màn Quản trị
export const HOL_NEAR = HOLIDAYS.filter(h => { const t = new Date(h.d).getTime(); return t >= TODAY.getTime() - 40 * 864e5 && t <= TODAY.getTime() + 40 * 864e5; });
const HOL_SET = new Set(HOLIDAYS.flatMap(h => h.m.map(id => id + '|' + h.d)));
export const isHol = (id, i) => HOL_SET.has(id + '|' + ymd(D[i]));
export const noQuote = (id, i) => isWk(i) || isHol(id, i);

M.forEach(m => {
  const mid = new Array(N), fr = m.free ? new Array(N) : null; let n = 0, nf = 0;
  for (let k = 0; k < N; k++) {
    const i = L - k; mid[i] = m.rate * Math.exp(-m.g * k / 365 + n); n = n * .997 + m.vol * gauss();
    if (fr) { fr[i] = m.free * Math.exp(-m.g * 1.4 * k / 365 + nf); nf = nf * .995 + m.vol * 3 * gauss(); }
  }
  m.flag = new Array(N);
  for (let i = 0; i < N; i++) { if (i > 0 && noQuote(m.id, i)) { mid[i] = mid[i - 1]; if (fr) fr[i] = fr[i - 1]; m.flag[i] = 'Không niêm yết'; } /* QT06 */ else m.flag[i] = i < I0612 ? 'Lịch sử' : 'Tự động'; }
  m.mid = mid; m.fr = fr; m.ovr = {};
  const base = mo => m.plan * (1 - m.g * (MO - mo) / 12); // kế hoạch mẫu neo vào tháng hiện tại
  const v1 = [...Array(12)].map((_, mo) => base(mo) * .985);
  m.ver = [
    { v: 1, eff: new Date(Y, 0, 1), by: 'Lê Thu Trang', note: 'Kế hoạch năm ' + Y, vals: v1 },
    ...(MO >= 6 ? [{ v: 2, eff: new Date(Y, 6, 1), by: 'Lê Thu Trang', note: 'Điều chỉnh giữa năm', vals: v1.map((x, mo) => (mo < 6 ? x : base(mo))) }] : []),
  ];
});
// Kế hoạch phần mềm dự báo (mẫu): mỗi đầu tháng hệ thống tự chốt một phiên bản dự báo tỷ giá cuối các tháng còn lại.
// Phiên bản đã chốt không đổi khi chạy lại dự báo, để so thực tế với kế hoạch có ý nghĩa. P.ĐTTC có thể bấm "Chốt" thêm.
{ const R3 = rng(31); M.forEach(m => { m.fv = []; for (let k = 0; k <= MO; k++) {
  const base = m.mid[dayIdx(Y, k, 1) - 1], vals = {};
  for (let j = k; j < 12; j++) vals[j] = base * Math.exp(m.g * (j - k + 1) / 12) * (1 + (R3() - .5) * m.vol * 8);
  m.fv.push({ v: k + 1, at: new Date(Y, k, 1), by: 'Hệ thống', how: 'Tự động đầu tháng', vals });
} }); }
MP.bi.mid[L - 1] = MP.bi.mid[L] / 1.024;
MP.ht.mid[L] = MP.ht.mid[L - 1]; MP.ht.flag[L] = 'Lỗi nguồn';
MP.mm.fr[L] = MP.mm.fr[L - 1]; MP.mm.frMissing = true;

export const buy = (m, i) => (m.ovr[i] ? m.ovr[i].b : m.mid[i] - m.sp * m.mid[i] / m.rate / 2);
export const sell = (m, i) => (m.ovr[i] ? m.ovr[i].s : m.mid[i] + m.sp * m.mid[i] / m.rate / 2);
export const val = (m, i, k) => (k === 'buy' ? buy(m, i) : k === 'sell' ? sell(m, i) : m.mid[i]);
export const srcAt = (m, i) => (m.id === 'vn' && i < I0612 ? 'MB Bank (lịch sử)' : m.flag[i] === 'Thủ công' ? 'Nhập tay' : m.src);
export const verAt = (m, dt) => { let r = null; for (const v of m.ver) if (!v.draft && v.eff <= dt) r = v; return r || m.ver[0]; };
export const planAt = (m, i) => {
  const dt = D[i], y = dt.getFullYear(), mo = dt.getMonth();
  if (y >= Y) return verAt(m, dt).vals[mo];
  return m.mid[dayIdx(y, 0, 1)] * (1 + m.g * (mo + 1) / 12 * .8);
};
// Tỷ giá thực tế cuối tháng (tháng đang chạy lấy số mới nhất) và kế hoạch cuối tháng, theo đề xuất P.ĐTTC
export const endOf = mo => Math.min(L, dayIdx(Y, mo + 1, 1) - 1);
export const actualEnd = (m, mo) => m.mid[endOf(mo)];
export const vtgPlanEnd = (m, mo) => verAt(m, new Date(Y, mo, 1)).vals[mo];
// phiên bản kế hoạch dự báo mặc định của một tháng: bản chốt gần nhất tính đến ngày đầu tháng
export const fvDefault = (m, mo) => { let r = null; for (const v of m.fv) if (v.at <= new Date(Y, mo, 1) && v.vals[mo] != null) r = v; return r; };
export const fvPlanEnd = (m, mo, vno) => { const v = vno ? m.fv.find(x => x.v === vno) : fvDefault(m, mo); return v && v.vals[mo] != null ? { v: v.v, val: v.vals[mo] } : null; };
export const firstOf = (y, mo) => { let i = dayIdx(y, mo, 1); while (i < L && isWk(i)) i++; return i; };
export const freeDev = (m, i) => (m.fr ? (m.fr[i] / m.mid[i] - 1) * 100 : null);
export const monthAvg = (m, ser, mo) => { const a = dayIdx(Y, mo, 1), b = Math.min(L, dayIdx(Y, mo + 1, 1) - 1); let s = 0, c = 0; for (let i = a; i <= b; i++) if (!isWk(i)) { s += ser[i]; c++; } return { avg: s / c, a, b }; };
export const flagColor = f => ({ 'Tự động': 'success', 'Lịch sử': 'default', 'Không niêm yết': 'default', 'Thủ công': 'processing', 'Lỗi nguồn': 'error', 'Chờ nhập tay': 'warning' }[f] || 'default');

export const RN = { viewer: 'Người xem', cv: 'Chuyên viên P.ĐTTC', admin: 'Quản trị P.KTCN' };
export const ME = { viewer: 'Vũ Minh Đức', cv: 'Lê Thu Trang', admin: 'Nguyễn Hải Nam' };
export const S = {
  users: [
    { k: 1, n: 'Vũ Minh Đức', email: 'duc.vm@vtg.local', u: 'Phòng Kế hoạch', r: 'viewer', t: dm(TODAY) + ' 15:02', on: true },
    { k: 2, n: 'Đỗ Ngọc Lan', email: 'lan.dn@vtg.local', u: 'Văn phòng Ban TGĐ', r: 'viewer', t: dm(daysAgo(1)) + ' 09:40', on: true },
    { k: 3, n: 'Lê Thu Trang', email: 'trang.lt@vtg.local', u: 'P.ĐTTC', r: 'cv', t: dm(TODAY) + ' 16:21', on: true },
    { k: 4, n: 'Phạm Quốc Huy', email: 'huy.pq@vtg.local', u: 'P.ĐTTC', r: 'cv', t: dm(TODAY) + ' 08:47', on: true },
    { k: 5, n: 'Nguyễn Hải Nam', email: 'nam.nh@vtg.local', u: 'P.KTCN', r: 'admin', t: dm(TODAY) + ' 14:10', on: true },
  ],
  act: [
    { t: at(TODAY, '16:21'), u: 'Lê Thu Trang', type: 'Xuất file', a: 'Xuất Excel bảng so sánh ' + monthLabel(MO).toLowerCase() },
    { t: at(TODAY, '14:10'), u: 'Nguyễn Hải Nam', type: 'Cấu hình', a: 'Đổi giờ chạy nguồn SUNAT sang 09:00 (GMT−5)' },
    { t: at(daysAgo(1), '09:40'), u: 'Đỗ Ngọc Lan', type: 'Đăng nhập', a: 'Đăng nhập qua SSO' },
    { t: at(daysAgo(2), '15:20'), u: 'Lê Thu Trang', type: 'Sửa số liệu', a: 'Hiệu chỉnh tỷ giá Tanzania ngày ' + dmy(daysAgo(2)) },
    { t: dmy(new Date(AUTO_FROM.getTime() - 864e5)) + ' 18:05', u: 'Nguyễn Hải Nam', type: 'Dữ liệu', a: 'Nạp dữ liệu lịch sử ' + START.getFullYear() + ' – ' + dmy(new Date(AUTO_FROM.getTime() - 864e5)) },
  ],
  alerts: [
    { id: 1, lvl: 'error', m: 'ht', t: '08:42', ti: 'Không đọc được trang Unibank sau 3 lần thử', de: 'Bot thử lúc 08:12, 08:22, 08:32 (giờ Haiti) đều lỗi; đã báo chuyên viên lúc 08:42. Đang tạm giữ số ngày ' + dm(daysAgo(1)) + '.', act: 'Nhập bù', open: true, tn: 'TN13.1–13.2' },
    { id: 2, lvl: 'warning', m: 'bi', t: '15:05', ti: 'Burundi tăng 2,40% so với ngày trước', de: 'Vượt ngưỡng biến động 2% một ngày (ngưỡng giả định). Kiểm tra lại trên trang BRB.', act: 'Xem biểu đồ', open: true, tn: 'TN13.3' },
    { id: 3, lvl: 'warning', m: 'mm', t: CFG.freeReminder, ti: 'Chưa có tỷ giá tự do Myanmar', de: 'Đến giờ nhắc ' + CFG.freeReminder + ' vẫn chưa nhập tay. Nguồn myanmarmarketprice.com đang chờ khảo sát.', act: 'Nhập tay', open: true, tn: 'TN03.2 · ĐX1' },
    { id: 4, lvl: 'success', m: 'pe', t: '09:10', ti: 'SUNAT trả số chậm, đã lấy được ở lần thử thứ 2', de: 'Tự đóng, không cần xử lý.', open: false, tn: 'TN13.1' },
  ],
  log: [{ k: 0, t: at(daysAgo(2), '15:20'), u: 'Lê Thu Trang', m: 'Tanzania · niêm yết', o: '2.448 / 2.498', n: '2.430 / 2.480', w: 'NMB cập nhật lại bảng giá lúc 15:00' }],
  runs: [1, 2].map(k => ({ k, t: at(daysAgo(k), '18:00'), m: 'Cả 9 thị trường', mod: 'Ensemble và 6 mô hình', h: 'Cuối tháng này – cuối năm +' + CFG.forecast.yearsAhead, ms: 412 - k * 7, u: 'Lịch chạy tự động' })),
  thr: { ...CFG.thr, remind: CFG.freeReminder, ch: ['email', 'sms'], to: ['Lê Thu Trang', 'Phạm Quốc Huy'] },
  holidays: CFG.holidays, // quy tắc ngày nghỉ: md = lặp lại hằng năm, d = một ngày cụ thể
};
export const SRC = [
  ...M.map(m => ({ k: m.id, m, free: false, name: m.src, url: m.url, lvl: m.lvl, rule: m.rule, lag: m.lag, run: m.run, tz: m.tz, on: true, retry: 3, gap: 10, fallback: 'Nhập tay hằng ngày' })),
  ...M.filter(m => m.fr).map(m => ({ k: m.id + '-f', m, free: true, name: m.freeManual ? 'myanmarmarketprice.com' : 'Binance P2P', url: m.freeManual ? 'myanmarmarketprice.com' : 'p2p.binance.com', lvl: m.freeManual ? 'Nhập tay' : 'API', rule: m.freeManual ? 'Chờ khảo sát nguồn, tạm nhập tay' : 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT (đề xuất)', lag: 0, run: m.freeManual ? CFG.freeReminder : '10:00', tz: 'GMT+7', on: true, retry: 3, gap: 10, fallback: 'Nhập tay' })),
];
export const srcStatus = r => (r.free ? (r.m.frMissing ? ['warning', 'Chờ nhập tay'] : ['success', 'Thành công'])
  : r.m.flag[L] === 'Lỗi nguồn' ? ['error', 'Lỗi sau 3 lần thử'] : r.m.flag[L] === 'Thủ công' ? ['processing', 'Đã nhập bù'] : ['success', 'Thành công']);
export const srcLog = r => (!r.free && r.m.id === 'ht'
  ? [['08:12', 'Lỗi', 1, 'Trang trả mã 503'], ['08:22', 'Lỗi', 2, 'Trang trả mã 503'], ['08:32', 'Lỗi', 3, 'Hết thời gian chờ 30 giây'], ['08:42', 'Cảnh báo', '–', 'Đã báo chuyên viên P.ĐTTC']]
  : r.free && r.m.freeManual ? [[CFG.freeReminder, 'Nhắc nhập tay', '–', 'Chưa có số']]
    : [[r.run, 'Thành công', r.m.id === 'pe' ? 2 : 1, r.m.id === 'pe' ? 'Lần 1 trang phản hồi chậm' : 'Lấy được ' + (r.free ? 'giá tự do' : 'mua và bán')]]);

// đối chiếu song song
// các phiên chạy song song: ngày làm việc từ PAR_FROM đến ngày dữ liệu
export const RD = []; for (let i = Math.max(0, Math.round((PAR_FROM - START) / 864e5)); i <= L; i++) if (!isWk(i)) RD.push(i);
export const PAR_FROM_S = dmy(PAR_FROM);
export const RC = { cells: {}, rate: 0 };
{ const R2 = rng(77); let ok = 0, tot = 0; M.forEach(m => { RC.cells[m.id] = RD.map(i => { let s = R2() < .025 ? 'x' : 'k'; if (m.id === 'ht' && i === L) s = 'm'; if (m.id === 'mm' && i === RD[3]) s = 'x'; if (s !== 'm') { tot++; if (s === 'k') ok++; } return s; }); }); RC.rate = ok / tot * 100; }
