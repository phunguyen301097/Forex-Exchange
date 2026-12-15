// Đọc tin tức từ bot thử /api/news (mục G5.5). Không lưu ở đâu cả, chỉ giữ trong bộ nhớ trang đang mở.
// Số giờ nhìn lại và chu kỳ tự đọc lại lấy từ cấu hình (Quản trị › Tham số hệ thống), không viết cứng.
import { useEffect, useState } from 'react';
import { CFG } from './config.js';

let cache = null, pending = null, timer = null;
const subs = new Set();
const emit = () => subs.forEach(f => f(cache));

export function loadNews(force = false) {
  if (pending) return pending;
  if (cache?.data && !force) return Promise.resolve(cache);
  cache = { ...(cache || {}), loading: true };
  emit();
  pending = Promise.resolve()
    .then(() => fetch('/api/news?h=' + CFG.news.lookbackHours, { headers: { accept: 'application/json' } }))
    .then(r => { if (!r.ok) throw new Error('Mã ' + r.status); return r.json(); })
    .then(data => { cache = { data, loading: false, err: null, at: new Date() }; })
    .catch(e => { cache = { ...(cache || {}), loading: false, err: e.message || 'Lỗi mạng' }; })
    .finally(() => { pending = null; emit(); });
  return pending;
}

export function useNews() {
  const [s, setS] = useState(cache || { loading: true });
  useEffect(() => {
    subs.add(setS); loadNews();
    if (!timer) timer = setInterval(() => subs.size && loadNews(true), CFG.news.refreshMinutes * 60000);
    return () => { subs.delete(setS); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return s;
}

// Gộp tin GDELT và tin RSS của NHTW, mới nhất trước.
export const newsItems = s => [
  ...(s?.data?.gdelt?.items || []).map(i => ({ ...i, src: 'GDELT' })),
  ...(s?.data?.cb || []).flatMap(c => (c.items || []).map(i => ({ ...i, src: c.name, tags: ['Thông cáo NHTW'] }))),
].sort((a, b) => (b.at || '').localeCompare(a.at || ''));

// Tin mẫu chỉ hiện khi bot chưa đọc được tin thật (ví dụ chạy ngoài Vercel).
export const SAMPLE = [
  { m: 'la', at: null, t: '09:15', title: '[Tin mẫu] Ngân hàng Trung ương Lào công bố biên độ tỷ giá tham chiếu tuần mới', tags: ['Chính sách'] },
  { m: 'mz', at: null, t: '10:40', title: '[Tin mẫu] Banco de Moçambique giữ nguyên lãi suất điều hành sau cuộc họp tháng này', tags: ['Lãi suất'] },
  { m: 'bi', at: null, t: '14:05', title: '[Tin mẫu] Burundi điều chỉnh tỷ giá chính thức, chênh lệch với thị trường tự do thu hẹp', tags: ['Tỷ giá'] },
  { m: 'mm', at: null, t: '15:30', title: '[Tin mẫu] Myanmar siết quy định chuyển ngoại tệ qua kênh không chính thức', tags: ['Quản lý ngoại hối'] },
];

export const NST = { ok: ['success', 'Đọc được'], blocked: ['error', 'Bị chặn'], format: ['orange', 'Lỗi định dạng'], error: ['default', 'Lỗi kết nối'] };
const p2 = n => String(n).padStart(2, '0');
export const whenVN = i => { if (!i.at) return i.t || '–'; const d = new Date(i.at); return `${p2(d.getHours())}:${p2(d.getMinutes())} ${p2(d.getDate())}/${p2(d.getMonth() + 1)}`; };
