// Chỉ báo kỹ thuật và dựng nến từ dữ liệu mẫu.
import { D, N, isWk, rng } from './data.js';

// Nến ngày. Nguồn cập nhật nhiều lần trong ngày (m.intra): mở, cao, thấp mô phỏng quanh giá đóng.
// Nguồn chỉ công bố 1 giá mỗi ngày: mỗi ngày chỉ có một số, nên mở = cao = thấp = đóng;
// nến tuần, tháng gom từ các giá ngày đó (mở là giá ngày đầu, đóng là giá ngày cuối, cao, thấp là giá ngày cao, thấp nhất).
const CACHE = {};
export const hasDayCandle = m => !!m.intra;
export function dailyBars(m) {
  if (CACHE[m.id]) return CACHE[m.id];
  if (!m.intra) {
    const out = [];
    for (let i = 0; i < N; i++) { if (isWk(i)) continue; const c = m.mid[i]; out.push({ i, t: D[i].getTime(), o: c, h: c, l: c, c, one: true }); }
    return (CACHE[m.id] = out);
  }
  const r = rng(4242 + m.id.charCodeAt(0) * 31 + m.id.charCodeAt(1));
  const g = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
  const out = []; let prev = null;
  for (let i = 0; i < N; i++) {
    if (isWk(i)) continue;
    const c = m.mid[i], o = prev == null ? c : prev * (1 + g() * m.vol * 0.35);
    const h = Math.max(o, c) * (1 + Math.abs(g()) * m.vol * 0.6), l = Math.min(o, c) * (1 - Math.abs(g()) * m.vol * 0.6);
    out.push({ i, t: D[i].getTime(), o, h, l, c }); prev = c;
  }
  return (CACHE[m.id] = out);
}

const key = (t, iv) => { const d = new Date(t); if (iv === 'M') return d.getFullYear() * 12 + d.getMonth(); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return d.toDateString(); };
export function resample(bars, iv) {
  if (iv === 'D') return bars;
  const out = []; let cur = null, k = null;
  for (const b of bars) {
    const kk = key(b.t, iv);
    if (kk !== k) { if (cur) out.push(cur); cur = { ...b }; k = kk; }
    else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.i = b.i; cur.tEnd = b.t; }
  }
  if (cur) out.push(cur);
  return out;
}
export function heikin(bars) {
  const out = []; let po = null, pc = null;
  for (const b of bars) {
    const c = (b.o + b.h + b.l + b.c) / 4, o = po == null ? (b.o + b.c) / 2 : (po + pc) / 2;
    out.push({ ...b, o, c, h: Math.max(b.h, o, c), l: Math.min(b.l, o, c) }); po = o; pc = c;
  }
  return out;
}
export function sma(v, n) { const o = new Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
export function ema(v, n) { const o = new Array(v.length).fill(null), k = 2 / (n + 1); let e = null; for (let i = 0; i < v.length; i++) { if (i < n - 1) continue; if (e == null) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += v[j]; e = s / n; } else e = v[i] * k + e * (1 - k); o[i] = e; } return o; }
export function boll(v, n = 20, z = 2) {
  const m = sma(v, n), up = new Array(v.length).fill(null), lo = new Array(v.length).fill(null);
  for (let i = n - 1; i < v.length; i++) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += (v[j] - m[i]) ** 2; const sd = Math.sqrt(s / n); up[i] = m[i] + z * sd; lo[i] = m[i] - z * sd; }
  return { m, up, lo };
}
export function rsi(v, n = 14) {
  const o = new Array(v.length).fill(null); let ag = 0, al = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1], g = Math.max(d, 0), l = Math.max(-d, 0);
    if (i <= n) { ag += g / n; al += l / n; if (i === n) o[i] = al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al); }
    else { ag = (ag * (n - 1) + g) / n; al = (al * (n - 1) + l) / n; o[i] = al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al); }
  }
  return o;
}
export function macd(v, f = 12, s = 26, sg = 9) {
  const a = ema(v, f), b = ema(v, s), line = v.map((_, i) => (a[i] != null && b[i] != null ? a[i] - b[i] : null));
  const start = line.findIndex(x => x != null), sig = new Array(v.length).fill(null);
  if (start >= 0) { const e = ema(line.slice(start), sg); e.forEach((x, j) => { sig[start + j] = x; }); }
  return { line, sig, hist: line.map((x, i) => (x != null && sig[i] != null ? x - sig[i] : null)) };
}
