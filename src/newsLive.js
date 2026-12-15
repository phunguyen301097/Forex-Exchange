// Tin tức do bot thu thập và lưu trong CSDL; trang đọc /api/news. Số giờ nhìn lại và chu kỳ đọc lại lấy từ tham số hệ thống.
import { useEffect, useState } from 'react';
import { CFG } from './config.js';
import { get } from './api.js';

let cache = null, pending = null, timer = null;
const subs = new Set();
const emit = () => subs.forEach(f => f(cache));

export function loadNews() {
  if (pending) return pending;
  cache = { ...(cache || {}), loading: !cache?.data };
  emit();
  pending = get('news?hours=' + CFG.news.lookbackHours)
    .then(data => { cache = { data, loading: false, err: null, at: new Date() }; })
    .catch(e => { cache = { ...(cache || {}), loading: false, err: e.message }; })
    .finally(() => { pending = null; emit(); });
  return pending;
}

export function useNews() {
  const [s, setS] = useState(cache || { loading: true });
  useEffect(() => {
    subs.add(setS); loadNews();
    if (!timer) timer = setInterval(() => subs.size && loadNews(), Math.max(5, CFG.news.refreshMinutes || 30) * 60000);
    return () => { subs.delete(setS); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, []);
  return s;
}

export const newsItems = s => s?.data?.items || [];
const p2 = n => String(n).padStart(2, '0');
const VN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false });
export const whenVN = i => { if (!i?.at) return '–'; const p = Object.fromEntries(VN.formatToParts(new Date(i.at)).map(x => [x.type, x.value])); return `${p.hour}:${p.minute} ${p.day}/${p.month}`; };
export { p2 };
