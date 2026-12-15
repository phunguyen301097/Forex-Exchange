// Tải Excel dự báo: mỗi thị trường một sheet, gồm từng ngày còn lại trong tháng và các mốc
// cuối tháng, cuối quý, cuối năm nay và N năm tiếp theo (theo cấu hình), đủ 4 loại giá.
import { M, L, D, buy, sell, dstr } from './data.js';
import { fcNow } from './fcStore.js';
import { dmy } from '../shared/forecast/engine.js';
import { makeXlsx, download } from './xlsx.js';
import { CFG } from './config.js';

// Giả định ghi trong file: giá mua, bán dự báo = giá trung bình dự báo cộng/trừ nửa chênh lệch mua bán hiện tại (tính theo %).
export const halfSpread = m => { const b = buy(m, L), s = sell(m, L), v = m.mid[L]; return b > 0 && s > 0 && v > 0 ? (s - b) / 2 / v : 0; };
export const ASSUME_BS = 'Giá mua, bán dự báo = giá trung bình dự báo trừ/cộng một nửa chênh lệch mua bán ngày cuối có số, giữ nguyên tỷ lệ % đó cho mọi mốc.';
export const ASSUME_FREE = () => 'Giá tự do chỉ dự báo khi đã thu thập đủ ' + CFG.forecast.freeAfterMonths + ' tháng số liệu (Quản trị › Tham số hệ thống).';

export function rowsFor(m) {
  const f = fcNow(m.id), fr = m.fr ? fcNow(m.id, 'fr') : null;
  if (!f) return { name: `${m.name} ${m.cur}`, rows: [[{ v: `Dự báo tỷ giá USD/${m.cur} · ${m.name}`, s: 'b' }], [{ v: 'Chưa đủ số liệu lịch sử để dự báo.', s: 'i' }]], widths: [40] };
  const hs = halfSpread(m), n = 'n' + Math.min(4, m.dec + 1);
  const c = v => ({ v: +v.toFixed(Math.min(6, m.dec + 3)), s: n });
  const line = (date, kind, x, xf) => [date, kind, c(x.ens * (1 - hs)), c(x.ens * (1 + hs)), c(x.ens), xf ? c(xf.ens) : '', c(x.lo80), c(x.hi80), c(x.lo95), c(x.hi95)];
  const head = ['Ngày', 'Loại mốc', 'Mua', 'Bán', 'Trung bình', 'Tự do', 'TB dải 80% thấp', 'TB dải 80% cao', 'TB dải 95% thấp', 'TB dải 95% cao'].map(v => ({ v, s: 'b' }));
  const rows = [
    [{ v: `Dự báo tỷ giá USD/${m.cur} · ${m.name}`, s: 'b' }],
    [{ v: `Số thực tế cuối cùng: ${dstr(D[L])} · trung bình ${m.mid[L] != null ? m.mid[L].toLocaleString('vi-VN') : '–'}`, s: 'i' }],
    [{ v: ASSUME_BS, s: 'i' }],
    ...(m.fr ? [[{ v: ASSUME_FREE(), s: 'i' }]] : []),
    [],
    [{ v: 'Từng ngày còn lại trong tháng', s: 'b' }], head,
    ...f.days.map((d, k) => line(dmy(d.t), d.wk ? 'Cuối tuần (QT06)' : 'Ngày', d, fr && fr.days[k])),
    [],
    [{ v: 'Theo mốc', s: 'b' }], head,
    ...f.hz.map((z, k) => line(z.date, z.rel, z, fr && fr.hz[k])),
  ];
  return { name: `${m.name} ${m.cur}`, rows, widths: [12, 22, 13, 13, 13, 13, 15, 15, 15, 15] };
}

export function downloadForecast(firstId) {
  const ms = [...M].sort((a, b) => (a.id === firstId ? -1 : b.id === firstId ? 1 : 0));
  download(makeXlsx(ms.map(rowsFor)), `Du_bao_ty_gia_${dstr(D[L]).replace(/\//g, '-')}.xlsx`);
}
