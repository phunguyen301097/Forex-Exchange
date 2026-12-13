// Dữ liệu mẫu giả lập cho bản demo. Không phải tỷ giá thật.
export const p2 = n => String(n).padStart(2, '0');
export const fmt = (v, d = 0) => (v == null || isNaN(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (v, d = 2) => (v == null || isNaN(v) ? '–' : (v > 0 ? '+' : '') + fmt(v, d) + '%');
export const dstr = t => p2(t.getDate()) + '/' + p2(t.getMonth() + 1) + '/' + t.getFullYear();
export const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const lvl = v => { const a = Math.abs(v); return a >= 5 ? 'bad' : a >= 2 ? 'warn' : 'ok'; };
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const R = rng(20261211);
export const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
export const nowHM = () => { const d = new Date(); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
export const nowHMS = () => { const d = new Date(); return nowHM() + ':' + p2(d.getSeconds()); };

export const TODAY = new Date(2026, 11, 11), START = new Date(2016, 0, 1);
export const D = []; for (let d = new Date(START); d <= TODAY; d.setDate(d.getDate() + 1)) D.push(new Date(d));
export const N = D.length, L = N - 1;
export const dayIdx = (y, m, d) => Math.round((new Date(y, m, d) - START) / 864e5);
export const I0612 = dayIdx(2026, 11, 6);
export const isWk = i => { const w = D[i].getDay(); return w === 0 || w === 6; };

export const M = [
  { id: 'vn', name: 'Việt Nam', cur: 'VND', src: 'Vietcombank', url: 'portal.vietcombank.com.vn', rate: 26215, sp: 240, g: .025, vol: .0018, dec: 0, plan: 26050, lvl: 'API', rule: 'Mua = Mua chuyển khoản, Bán = Bán', lag: 0, run: '16:00', tz: 'GMT+7', i: .045, pi: .035 },
  { id: 'la', name: 'Lào', cur: 'LAK', src: 'BCEL', url: 'bcel.com.la', rate: 21650, sp: 140, g: .07, vol: .0025, dec: 0, plan: 21300, free: 22480, lvl: 'Đọc trang web', rule: 'Mua = cột BILL, Bán = Sell Rates', lag: 0, run: '16:30', tz: 'GMT+7', i: .12, pi: .09 },
  { id: 'pe', name: 'Peru', cur: 'PEN', src: 'SUNAT', url: 'sunat.gob.pe', rate: 3.7465, sp: .009, g: 0, vol: .003, dec: 3, plan: 3.78, lvl: 'Đọc trang web', rule: 'Một giá mua, một giá bán', lag: 1, run: '09:00', tz: 'GMT−5', i: .045, pi: .025 },
  { id: 'bi', name: 'Burundi', cur: 'BIF', src: 'BRB', url: 'brb.bi', rate: 2978.5, sp: 12, g: .07, vol: .0015, dec: 1, plan: 2950, free: 7380, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+2', i: .12, pi: .2 },
  { id: 'tz', name: 'Tanzania', cur: 'TZS', src: 'NMB', url: 'nmbbank.co.tz', rate: 2452, sp: 50, g: .04, vol: .0025, dec: 0, plan: 2520, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+3', i: .06, pi: .04 },
  { id: 'ht', name: 'Haiti', cur: 'HTG', src: 'Unibank', url: 'unibankhaiti.com', rate: 131.2, sp: 3.5, g: .06, vol: .0025, dec: 2, plan: 132.5, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '08:00', tz: 'GMT−5', i: .1, pi: .25 },
  { id: 'mz', name: 'Mozambique', cur: 'MZN', src: 'Banco de Moçambique', url: 'bancomoc.mz', rate: 63.92, sp: .64, g: .03, vol: .001, dec: 2, plan: 64.1, free: 68.9, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '15:00', tz: 'GMT+2', i: .1, pi: .04 },
  { id: 'mm', name: 'Myanmar', cur: 'MMK', src: 'NH Trung ương Myanmar', url: 'cbm.gov.mm', rate: 2100, sp: 0, g: .08, vol: .0004, dec: 0, plan: 2100, free: 4420, freeManual: true, lvl: 'Đọc trang web', rule: 'Một giá (mua = bán = trung bình)', lag: 0, run: '14:00', tz: 'GMT+6:30', i: .1, pi: .2 },
  { id: 'do', name: 'CH Dominica', cur: 'DOP', src: 'Banco Central', url: 'bancentral.gov.do', rate: 63.55, sp: .6, g: .045, vol: .002, dec: 2, plan: 62.8, lvl: 'Đọc trang web', rule: 'Chờ P.ĐTTC chốt', lag: 0, run: '17:00', tz: 'GMT−4', i: .06, pi: .04 },
];
export const MP = Object.fromEntries(M.map(m => [m.id, m]));
export const MAPE = { vn: [1.2, 2.4, 3.1], la: [4.8, 6.5, 5.2], pe: [1.9, 2.8, 3.4], bi: [3.6, 8.9, 7.4], tz: [2.2, 3.0, 3.9], ht: [4.1, 7.8, 6.0], mz: [1.5, 2.7, 3.3], mm: [5.4, 9.6, 8.1], do: [1.8, 2.6, 2.9] };

M.forEach(m => {
  const mid = new Array(N), fr = m.free ? new Array(N) : null; let n = 0, nf = 0;
  for (let k = 0; k < N; k++) {
    const i = L - k; mid[i] = m.rate * Math.exp(-m.g * k / 365 + n); n = n * .997 + m.vol * gauss();
    if (fr) { fr[i] = m.free * Math.exp(-m.g * 1.4 * k / 365 + nf); nf = nf * .995 + m.vol * 3 * gauss(); }
  }
  m.flag = new Array(N);
  for (let i = 0; i < N; i++) { if (i > 0 && isWk(i)) { mid[i] = mid[i - 1]; if (fr) fr[i] = fr[i - 1]; m.flag[i] = 'Không niêm yết'; } else m.flag[i] = i < I0612 ? 'Lịch sử' : 'Tự động'; }
  m.mid = mid; m.fr = fr; m.ovr = {};
  const base = mo => m.plan * (1 - m.g * (11 - mo) / 12);
  const v1 = [...Array(12)].map((_, mo) => base(mo) * .985);
  m.ver = [
    { v: 1, eff: new Date(2026, 0, 1), by: 'Lê Thu Trang', note: 'Kế hoạch năm 2026', vals: v1 },
    { v: 2, eff: new Date(2026, 6, 1), by: 'Lê Thu Trang', note: 'Điều chỉnh giữa năm', vals: v1.map((x, mo) => (mo < 6 ? x : base(mo))) },
  ];
});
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
  if (y >= 2026) return verAt(m, dt).vals[mo];
  return m.mid[dayIdx(y, 0, 1)] * (1 + m.g * (mo + 1) / 12 * .8);
};
export const firstOf = (y, mo) => { let i = dayIdx(y, mo, 1); while (i < L && isWk(i)) i++; return i; };
export const freeDev = (m, i) => (m.fr ? (m.fr[i] / m.mid[i] - 1) * 100 : null);
export const monthAvg = (m, ser, mo) => { const a = dayIdx(2026, mo, 1), b = Math.min(L, dayIdx(2026, mo + 1, 1) - 1); let s = 0, c = 0; for (let i = a; i <= b; i++) if (!isWk(i)) { s += ser[i]; c++; } return { avg: s / c, a, b }; };
export const flagColor = f => ({ 'Tự động': 'success', 'Lịch sử': 'default', 'Không niêm yết': 'default', 'Thủ công': 'processing', 'Lỗi nguồn': 'error', 'Chờ nhập tay': 'warning' }[f] || 'default');

export function fcVal(m, mod, h) {
  const S = m.mid[L];
  if (mod === 'B') return S * Math.pow((1 + m.i) / 1.04, h / 12);
  if (mod === 'C') return S * Math.pow((1 + m.pi) / 1.028, h / 12);
  let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0;
  for (let i = L - 364; i <= L; i++) { if (isWk(i)) continue; const x = i - L, y = Math.log(m.mid[i]); sx += x; sy += y; sxx += x * x; sxy += x * y; n++; }
  const b = (n * sxy - sx * sy) / (n * sxx - sx * sx); return S * Math.exp(b * h * 30.4);
}

export const RN = { viewer: 'Người xem', cv: 'Chuyên viên P.ĐTTC', admin: 'Quản trị P.KTCN' };
export const ME = { viewer: 'Vũ Minh Đức', cv: 'Lê Thu Trang', admin: 'Nguyễn Hải Nam' };
export const S = {
  users: [
    { k: 1, n: 'Vũ Minh Đức', email: 'duc.vm@vtg.local', u: 'Phòng Kế hoạch', r: 'viewer', t: '11/12 15:02', on: true },
    { k: 2, n: 'Đỗ Ngọc Lan', email: 'lan.dn@vtg.local', u: 'Văn phòng Ban TGĐ', r: 'viewer', t: '10/12 09:40', on: true },
    { k: 3, n: 'Lê Thu Trang', email: 'trang.lt@vtg.local', u: 'P.ĐTTC', r: 'cv', t: '11/12 16:21', on: true },
    { k: 4, n: 'Phạm Quốc Huy', email: 'huy.pq@vtg.local', u: 'P.ĐTTC', r: 'cv', t: '11/12 08:47', on: true },
    { k: 5, n: 'Nguyễn Hải Nam', email: 'nam.nh@vtg.local', u: 'P.KTCN', r: 'admin', t: '11/12 14:10', on: true },
  ],
  act: [
    { t: '11/12/2026 16:21', u: 'Lê Thu Trang', type: 'Xuất file', a: 'Xuất Excel bảng so sánh tháng 12/2026' },
    { t: '11/12/2026 14:10', u: 'Nguyễn Hải Nam', type: 'Cấu hình', a: 'Đổi giờ chạy nguồn SUNAT sang 09:00 (GMT−5)' },
    { t: '10/12/2026 09:40', u: 'Đỗ Ngọc Lan', type: 'Đăng nhập', a: 'Đăng nhập qua SSO' },
    { t: '09/12/2026 15:20', u: 'Lê Thu Trang', type: 'Sửa số liệu', a: 'Hiệu chỉnh tỷ giá Tanzania ngày 09/12/2026' },
    { t: '05/12/2026 18:05', u: 'Nguyễn Hải Nam', type: 'Dữ liệu', a: 'Nạp dữ liệu lịch sử 2016 – 05/12/2026' },
  ],
  alerts: [
    { id: 1, lvl: 'error', m: 'ht', t: '08:42', ti: 'Không đọc được trang Unibank sau 3 lần thử', de: 'Bot thử lúc 08:12, 08:22, 08:32 (giờ Haiti) đều lỗi; đã báo chuyên viên lúc 08:42. Đang tạm giữ số ngày 10/12.', act: 'Nhập bù', open: true, tn: 'TN13.1–13.2' },
    { id: 2, lvl: 'warning', m: 'bi', t: '15:05', ti: 'Burundi tăng 2,40% so với ngày trước', de: 'Vượt ngưỡng biến động 2% một ngày (ngưỡng giả định). Kiểm tra lại trên trang BRB.', act: 'Xem biểu đồ', open: true, tn: 'TN13.3' },
    { id: 3, lvl: 'warning', m: 'mm', t: '16:00', ti: 'Chưa có tỷ giá tự do Myanmar', de: 'Đến giờ nhắc 16:00 vẫn chưa nhập tay. Nguồn myanmarmarketprice.com đang chờ khảo sát.', act: 'Nhập tay', open: true, tn: 'TN03.2 · ĐX1' },
    { id: 4, lvl: 'success', m: 'pe', t: '09:10', ti: 'SUNAT trả số chậm, đã lấy được ở lần thử thứ 2', de: 'Tự đóng, không cần xử lý.', open: false, tn: 'TN13.1' },
  ],
  log: [{ k: 0, t: '09/12/2026 15:20', u: 'Lê Thu Trang', m: 'Tanzania · niêm yết', o: '2.448 / 2.498', n: '2.430 / 2.480', w: 'NMB cập nhật lại bảng giá lúc 15:00' }],
  runs: [{ k: 1, t: '10/12/2026 10:15', m: 'vn', mod: 'A', h: 6, u: 'Phạm Quốc Huy' }, { k: 2, t: '08/12/2026 14:30', m: 'la', mod: 'C', h: 12, u: 'Lê Thu Trang' }],
  thr: { planWarn: 2, planBad: 5, day: 2, mape: 5, match: 0.01, retry: 3, gap: 10, alertMin: 30, remind: '16:00', ch: ['email', 'sms'], to: ['Lê Thu Trang', 'Phạm Quốc Huy'] },
  holidays: [
    { d: '2026-12-25', m: ['pe', 'bi', 'tz', 'ht', 'mz', 'do'], n: 'Giáng sinh' },
    { d: '2026-12-31', m: ['vn'], n: 'Nghỉ cuối năm (giả định)' },
    { d: '2027-01-01', m: M.map(m => m.id), n: 'Năm mới' },
    { d: '2026-12-02', m: ['la'], n: 'Quốc khánh Lào' },
    { d: '2026-12-09', m: ['tz'], n: 'Ngày độc lập Tanzania' },
  ],
};
export const SRC = [
  ...M.map(m => ({ k: m.id, m, free: false, name: m.src, url: m.url, lvl: m.lvl, rule: m.rule, lag: m.lag, run: m.run, tz: m.tz, on: true, retry: 3, gap: 10, fallback: 'Nhập tay hằng ngày' })),
  ...M.filter(m => m.fr).map(m => ({ k: m.id + '-f', m, free: true, name: m.freeManual ? 'myanmarmarketprice.com' : 'Binance P2P', url: m.freeManual ? 'myanmarmarketprice.com' : 'p2p.binance.com', lvl: m.freeManual ? 'Nhập tay' : 'API', rule: m.freeManual ? 'Chờ khảo sát 14–16/12, tạm nhập tay' : 'Trung vị 10 quảng cáo tốt nhất, quy đổi qua USDT (đề xuất)', lag: 0, run: m.freeManual ? '16:00' : '10:00', tz: 'GMT+7', on: true, retry: 3, gap: 10, fallback: 'Nhập tay' })),
];
export const srcStatus = r => (r.free ? (r.m.frMissing ? ['warning', 'Chờ nhập tay'] : ['success', 'Thành công'])
  : r.m.flag[L] === 'Lỗi nguồn' ? ['error', 'Lỗi sau 3 lần thử'] : r.m.flag[L] === 'Thủ công' ? ['processing', 'Đã nhập bù'] : ['success', 'Thành công']);
export const srcLog = r => (!r.free && r.m.id === 'ht'
  ? [['08:12', 'Lỗi', 1, 'Trang trả mã 503'], ['08:22', 'Lỗi', 2, 'Trang trả mã 503'], ['08:32', 'Lỗi', 3, 'Hết thời gian chờ 30 giây'], ['08:42', 'Cảnh báo', '–', 'Đã báo chuyên viên P.ĐTTC']]
  : r.free && r.m.freeManual ? [['16:00', 'Nhắc nhập tay', '–', 'Chưa có số']]
    : [[r.run, 'Thành công', r.m.id === 'pe' ? 2 : 1, r.m.id === 'pe' ? 'Lần 1 trang phản hồi chậm' : 'Lấy được ' + (r.free ? 'giá tự do' : 'mua và bán')]]);

// đối chiếu song song
export const RD = [1, 2, 3, 4, 7, 8, 9, 10, 11].map(d => dayIdx(2026, 11, d));
export const RC = { cells: {}, rate: 0 };
{ const R2 = rng(77); let ok = 0, tot = 0; M.forEach(m => { RC.cells[m.id] = RD.map(i => { let s = R2() < .025 ? 'x' : 'k'; if (m.id === 'ht' && i === L) s = 'm'; if (m.id === 'mm' && i === RD[3]) s = 'x'; if (s !== 'm') { tot++; if (s === 'k') ok++; } return s; }); }); RC.rate = ok / tot * 100; }
