// Đọc kết quả bot thử từ /api/rates. Không lưu ở đâu cả, chỉ giữ trong bộ nhớ trang đang mở.
import { useEffect, useState } from 'react';

let cache = null, pending = null;
const subs = new Set();
const emit = () => subs.forEach(f => f(cache));

export function loadLive(force = false) {
  if (pending) return pending;
  if (cache?.data && !force) return Promise.resolve(cache);
  cache = { ...(cache || {}), loading: true };
  emit();
  pending = fetch('/api/rates', { headers: { accept: 'application/json' } })
    .then(r => { if (!r.ok) throw new Error('Mã ' + r.status); return r.json(); })
    .then(data => { cache = { data, loading: false, err: null, at: new Date() }; })
    .catch(e => { cache = { ...(cache || {}), loading: false, err: e.message || 'Lỗi mạng' }; })
    .finally(() => { pending = null; emit(); });
  return pending;
}

export function useLive() {
  const [s, setS] = useState(cache || { loading: true });
  useEffect(() => { subs.add(setS); loadLive(); return () => subs.delete(setS); }, []);
  return s;
}
export const byId = s => Object.fromEntries((s?.data?.results || []).map(r => [r.id, r]));
export const ST = {
  ok: ['success', 'Đọc được'], stale: ['warning', 'Không có số hôm nay'], blocked: ['error', 'Bị chặn'],
  format: ['orange', 'Lỗi định dạng'], browser: ['purple', 'Cần trình duyệt'], error: ['default', 'Lỗi kết nối'],
};
export const hasNum = r => r && (r.status === 'ok' || r.status === 'stale');
