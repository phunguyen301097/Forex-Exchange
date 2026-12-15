// Tải Excel dự báo: mỗi thị trường một sheet, gồm từng ngày còn lại trong tháng và các mốc
// cuối tháng, cuối quý, cuối năm nay và 4 năm tiếp theo, đủ 4 loại giá.
import { M, L, D, buy, sell, dstr } from './data.js';
import { fcNow } from './fcStore.js';
import { dmy } from './forecast.js';
import { makeXlsx, download } from './xlsx.js';

// Giả định ghi trong file: giá mua, bán dự báo = giá trung bình dự báo cộng/trừ nửa chênh lệch mua bán hiện tại (tính theo %).
export const halfSpread = m => (sell(m, L) - buy(m, L)) / 2 / m.mid[L];
export const ASSUME_BS = 'Giá mua, bán dự báo = giá trung bình dự báo trừ/cộng một nửa chênh lệch mua bán ngày cuối có số, giữ nguyên tỷ lệ % đó cho mọi mốc.';
export const ASSUME_FREE = 'Giá tự do dự báo chạy trên chuỗi lịch sử mẫu. Hệ thống thật chỉ chạy khi đã thu thập đủ 3 tháng giá tự do (giả định D4, chờ P.ĐTTC xác nhận).';
const KIND = { month: 'Cuối tháng', quarter: 'Cuối quý', year: 'Cuối năm' };

export function rowsFor(m) {
  const f = fcNow(m.id), fr = m.fr ? fcNow(m.id, 'fr') : null, hs = halfSpread(m), n = 'n' + Math.min(4, m.dec + 1);
  const c = v => ({ v: +v.toFixed(Math.min(6, m.dec + 3)), s: n });
  const line = (date, kind, x, xf) => [date, kind, c(x.ens * (1 - hs)), c(x.ens * (1 + hs)), c(x.ens), xf ? c(xf.ens) : '', c(x.lo80), c(x.hi80), c(x.lo95), c(x.hi95)];
  const head = ['Ngày', 'Loại mốc', 'Mua', 'Bán', 'Trung bình', 'Tự do', 'TB dải 80% thấp', 'TB dải 80% cao', 'TB dải 95% thấp', 'TB dải 95% cao'].map(v => ({ v, s: 'b' }));
  const rows = [
    [{ v: `Dự báo tỷ giá USD/${m.cur} · ${m.name}`, s: 'b' }],
    [{ v: `Số thực tế cuối cùng: ${dstr(D[L])} · trung bình ${m.mid[L].toLocaleString('vi-VN')} · dữ liệu mẫu của bản demo`, s: 'i' }],
    [{ v: ASSUME_BS, s: 'i' }],
    ...(m.fr ? [[{ v: ASSUME_FREE, s: 'i' }]] : []),
    [],
    [{ v: 'Từng ngày còn lại trong tháng', s: 'b' }], head,
    ...f.days.map((d, k) => line(dmy(d.t), d.wk ? 'Cuối tuần (QT06)' : 'Ngày', d, fr && fr.days[k])),
    [],
    [{ v: 'Theo mốc', s: 'b' }], head,
    ...f.hz.map((z, k) => line(z.date, z.kinds.map(x => KIND[x]).join(', '), z, fr && fr.hz[k])),
  ];
  return { name: `${m.name} ${m.cur}`, rows, widths: [12, 22, 13, 13, 13, 13, 15, 15, 15, 15] };
}

export function downloadForecast(firstId) {
  const ms = [...M].sort((a, b) => (a.id === firstId ? -1 : b.id === firstId ? 1 : 0));
  download(makeXlsx(ms.map(rowsFor)), `Du_bao_ty_gia_${dstr(D[L]).replace(/\//g, '-')}.xlsx`);
}
