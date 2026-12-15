// Chỉ báo kỹ thuật và dựng nến từ số liệu ngày (nến trong ngày lấy từ các lần cập nhật của nguồn).
import { D, N, isWk, type MarketView } from '../store/data.ts';

type Num = number | null;
/** Một cây nến: chỉ số ngày i, thời điểm t (ms), mở/cao/thấp/đóng; one = ngày chỉ có một số; tEnd = ngày cuối của nến gộp. */
export interface Bar { i: number; t: number; o: number; h: number; l: number; c: number; one?: boolean; tEnd?: number }

// Nến ngày. Nguồn cập nhật nhiều lần trong ngày: mở, cao, thấp, đóng lấy từ các lần số đổi trong ngày mà bot ghi lại (m.ohlc).
// Ngày chỉ có một số: mở = cao = thấp = đóng; nến tuần, tháng gom từ các giá ngày.
// Bộ nhớ đệm theo mảng dữ liệu: tải lại dữ liệu từ máy chủ thì tự tính lại.

const CACHE = new WeakMap<Num[], Bar[]>();
export const hasDayCandle = (m: MarketView) => !!m.intra && !!m.ohlc && Object.keys(m.ohlc).length > 0;
export function dailyBars(m: MarketView): Bar[] {
  const hit = CACHE.get(m.mid); if (hit) return hit;
  const out: Bar[] = [];
  for (let i = 0; i < N; i++) {
    if (isWk(i)) continue;
    const c = m.mid[i]; if (c == null) continue;
    const x = m.ohlc && m.ohlc[i];
    out.push(x ? { i, t: D[i].getTime(), o: x[0], h: Math.max(x[1], c), l: Math.min(x[2], c), c } : { i, t: D[i].getTime(), o: c, h: c, l: c, c, one: true });
  }
  CACHE.set(m.mid, out);
  return out;
}

const key = (t: number, iv: string) => { const d = new Date(t); if (iv === 'M') return d.getFullYear() * 12 + d.getMonth(); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return d.toDateString(); };
export function resample(bars: Bar[], iv: string): Bar[] {
  if (iv === 'D') return bars;
  const out: Bar[] = []; let cur: Bar | null = null, k: string | number | null = null;
  for (const b of bars) {
    const kk = key(b.t, iv);
    if (kk !== k) { if (cur) out.push(cur); cur = { ...b }; k = kk; }
    else if (cur) { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.i = b.i; cur.tEnd = b.t; }
  }
  if (cur) out.push(cur);
  return out;
}
export function heikin(bars: Bar[]): Bar[] {
  const out: Bar[] = []; let po: number | null = null, pc = 0;
  for (const b of bars) {
    const c = (b.o + b.h + b.l + b.c) / 4, o: number = po == null ? (b.o + b.c) / 2 : (po + pc) / 2;
    out.push({ ...b, o, c, h: Math.max(b.h, o, c), l: Math.min(b.l, o, c) }); po = o; pc = c;
  }
  return out;
}
export function sma(v: number[], n: number): Num[] { const o: Num[] = new Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
export function ema(v: number[], n: number): Num[] { const o: Num[] = new Array(v.length).fill(null), k = 2 / (n + 1); let e: number | null = null; for (let i = 0; i < v.length; i++) { if (i < n - 1) continue; if (e == null) { let s = 0; for (let j = i - n + 1; j <= i; j++) s += v[j]; e = s / n; } else e = v[i] * k + e * (1 - k); o[i] = e; } return o; }
export function boll(v: number[], n = 20, z = 2) {
  const m = sma(v, n), up: Num[] = new Array(v.length).fill(null), lo: Num[] = new Array(v.length).fill(null);
  for (let i = n - 1; i < v.length; i++) { const mi = m[i] as number; let s = 0; for (let j = i - n + 1; j <= i; j++) s += (v[j] - mi) ** 2; const sd = Math.sqrt(s / n); up[i] = mi + z * sd; lo[i] = mi - z * sd; }
  return { m, up, lo };
}
export function rsi(v: number[], n = 14): Num[] {
  const o: Num[] = new Array(v.length).fill(null); let ag = 0, al = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1], g = Math.max(d, 0), l = Math.max(-d, 0);
    if (i <= n) { ag += g / n; al += l / n; if (i === n) o[i] = al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al); }
    else { ag = (ag * (n - 1) + g) / n; al = (al * (n - 1) + l) / n; o[i] = al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al); }
  }
  return o;
}
export function macd(v: number[], f = 12, s = 26, sg = 9) {
  const a = ema(v, f), b = ema(v, s), line: Num[] = v.map((_, i) => { const ai = a[i], bi = b[i]; return ai != null && bi != null ? ai - bi : null; });
  const start = line.findIndex(x => x != null), sig: Num[] = new Array(v.length).fill(null);
  if (start >= 0) { const e = ema(line.slice(start) as number[], sg); e.forEach((x, j) => { sig[start + j] = x; }); }
  return { line, sig, hist: line.map((x, i) => { const si = sig[i]; return x != null && si != null ? x - si : null; }) };
}
