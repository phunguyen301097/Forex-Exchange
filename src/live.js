// Bảng điện đọc /api/rates/today (số bot đã lưu trong CSDL). Trang đang mở thì đọc lại theo chu kỳ trong tham số hệ thống.
import { useEffect, useState } from 'react';
import { CFG } from './config.js';
import { get } from './api.js';

let cache = null, pending = null, timer = null;
const subs = new Set();
const emit = () => subs.forEach(f => f(cache));

export function loadLive() {
  if (pending) return pending;
  cache = { ...(cache || {}), loading: !cache?.data, refreshing: true };
  emit();
  pending = get('rates/today')
    .then(data => { cache = { data, loading: false, refreshing: false, err: null, at: new Date() }; })
    .catch(e => { cache = { ...(cache || {}), loading: false, refreshing: false, err: e.message }; })
    .finally(() => { pending = null; emit(); });
  return pending;
}

export function useLive() {
  const [s, setS] = useState(cache || { loading: true });
  useEffect(() => {
    subs.add(setS); loadLive();
    if (!timer) timer = setInterval(() => subs.size && loadLive(), Math.max(1, CFG.liveRefreshMinutes || 5) * 60000);
    return () => { subs.delete(setS); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return s;
}
