// Bộ mô hình dự báo tỷ giá giai đoạn 1, chạy trong trình duyệt, không cần thư viện ngoài.
// Tự viết theo công thức chuẩn. Mọi phép tính làm trên log tỷ giá theo phiên (ngày có niêm yết).
// Chạy trên số liệu thật trong CSDL (trình duyệt) và trên máy chủ khi tự chốt dự báo đầu tháng.
import type { Band, ForecastInput, ForecastResult, Horizon, HorizonKind, HorizonResult, ModelKey, ModelStat, PathPoint, DayPoint } from '../contracts/forecast.js';

/** Log dự báo sau h phiên. */
type Fn = (h: number) => number;
/** Giả định vĩ mô của thị trường cho PPP, UIP. */
type Macro = { i: number; pi: number; usI?: number; usPi?: number };
export interface ModelInfo { k: ModelKey; name: string; short: string; desc: string }

export const SPY = 252; // số phiên một năm
export const US = { i: 0.04, pi: 0.028 }; // mặc định khi đầu vào không kèm lãi suất, lạm phát USD (Quản trị › Tham số hệ thống)
// Mốc dự báo theo lịch (đề xuất P.ĐTTC): cuối các tháng còn lại trong năm, cuối các quý còn lại,
// cuối năm nay và cuối N năm tiếp theo (N lấy từ cấu hình). Mọi mốc tính từ ngày có số cuối cùng,
// nên sang năm mới không phải sửa mã. Mốc trùng ngày (ví dụ tháng 12) gộp làm một.
const QN = ['I', 'II', 'III', 'IV'];
const pad = (n: number) => String(n).padStart(2, '0');
export const dmy = (t: number | Date) => { const d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
// số phiên (thứ Hai–thứ Sáu) từ ngày a đến ngày b; mốc rơi vào cuối tuần thì lấy phiên gần nhất trước đó (QT06)
export function sessionsTo(a: number, b: number) { const d = new Date(a); let k = 0; while (true) { d.setDate(d.getDate() + 1); if (d.getTime() > b) break; const w = d.getDay(); if (w !== 0 && w !== 6) k++; } return k; }
const relMonth = (j: number) => (j === 0 ? 'tháng này' : j === 1 ? 'tháng sau' : '+' + j + ' tháng');
const relQuarter = (j: number) => (j === 0 ? 'quý này' : j === 1 ? 'quý sau' : '+' + j + ' quý');
const relYear = (j: number) => (j === 0 ? 'năm nay' : j === 1 ? 'năm sau' : '+' + j + ' năm');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
interface Acc { k: string; t: number; kinds: HorizonKind[]; parts: string[]; rels: Partial<Record<HorizonKind, string>>; offs: Partial<Record<HorizonKind, number>> }
export function calHorizons(lastMs: number, years = 4): Horizon[] {
  const last = new Date(lastMs), y = last.getFullYear(), m0 = last.getMonth(), q0 = Math.floor(m0 / 3), out = new Map<string, Acc>();
  const add = (dt: Date, kind: HorizonKind, j: number, abs: string) => {
    if (dt.getTime() <= lastMs) return;
    const k = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
    const o: Acc = out.get(k) || { k, t: dt.getTime(), kinds: [], parts: [], rels: {}, offs: {} };
    o.kinds.push(kind); o.parts.push(abs); o.offs[kind] = j;
    o.rels[kind] = 'cuối ' + (kind === 'month' ? relMonth(j) : kind === 'quarter' ? relQuarter(j) : relYear(j));
    out.set(k, o);
  };
  for (let mo = m0; mo < 12; mo++) add(new Date(y, mo + 1, 0), 'month', mo - m0, 'cuối tháng ' + (mo + 1) + '/' + y);
  for (let q = q0; q < 4; q++) add(new Date(y, q * 3 + 3, 0), 'quarter', q - q0, 'cuối quý ' + QN[q] + '/' + y);
  for (let j = 0; j <= years; j++) add(new Date(y + j, 12, 0), 'year', j, 'cuối năm ' + (y + j));
  return [...out.values()].sort((a, b) => a.t - b.t).map(o => {
    // tên ngắn theo kỳ lớn nhất: năm > quý > tháng (tháng 12 thì là "Cuối năm nay")
    const main = o.kinds.includes('year') ? 'year' : o.kinds.includes('quarter') ? 'quarter' : 'month';
    const kinds = (['month', 'quarter', 'year'] as const).filter(x => o.kinds.includes(x));
    return {
      k: o.k, t: o.t, kinds: o.kinds, offs: o.offs, h: Math.max(1, sessionsTo(lastMs, o.t)), date: dmy(o.t),
      label: cap(o.parts.join(' · ')), // tên đầy đủ theo lịch, ví dụ "Cuối tháng 12/2026 · cuối quý IV/2026 · cuối năm 2026"
      rel: cap(kinds.map(x => o.rels[x]).join(' · ')), // tên tương đối, ví dụ "Cuối tháng này · cuối quý này · cuối năm nay"
      short: cap(o.rels[main]!), // tên trên nút chọn, ví dụ "Cuối năm nay", "Cuối năm sau", "Cuối +2 năm"
      // mốc hiện trên nút chọn: cuối tháng này, cuối quý này, cuối các năm; các tháng, quý còn lại xem trong bảng
      pick: o.offs.month === 0 || o.offs.quarter === 0 || o.kinds.includes('year'),
    };
  });
}
export const MODELS: ModelInfo[] = [
  { k: 'rw', name: 'Random Walk', short: 'RW', desc: 'Giữ nguyên tỷ giá hôm nay. Là mốc so sánh cho mọi mô hình.' },
  { k: 'drift', name: 'RW + xu hướng', short: 'RW+XH', desc: 'Tỷ giá hôm nay cộng tốc độ mất giá bình quân 504 phiên gần nhất.' },
  { k: 'holt', name: 'Holt tắt dần', short: 'Holt', desc: 'Đi theo đà gần đây, đà yếu dần theo thời gian. Tham số chọn theo sai số một bước.' },
  { k: 'ar1', name: 'AR(1)', short: 'AR(1)', desc: 'Mức thay đổi hôm nay phụ thuộc mức thay đổi hôm qua, ước lượng bằng bình phương nhỏ nhất.' },
  { k: 'ppp', name: 'PPP', short: 'PPP', desc: 'Ngang giá sức mua: nội tệ mất giá theo chênh lệch lạm phát với Mỹ.' },
  { k: 'uip', name: 'UIP', short: 'UIP', desc: 'Ngang giá lãi suất: nội tệ mất giá theo chênh lệch lãi suất với USD, tính tối đa 3 năm.' },
];
export const Z80 = 1.2816, Z95 = 1.96;
const WIN = 504, ORIGINS = 12, STEP = 21;

/* ---------- từng mô hình: nhận log tỷ giá y[0..T], trả hàm f(h) = log dự báo sau h phiên ---------- */
function mRW(y: number[], T: number): Fn { const v = y[T]; return () => v; }

function mDrift(y: number[], T: number): Fn {
  const a = Math.max(0, T - WIN); const mu = (y[T] - y[a]) / Math.max(1, T - a);
  return h => y[T] + mu * h;
}

const HOLT_GRID: [number, number, number][] = [];
for (const al of [0.05, 0.15, 0.3, 0.5, 0.8]) for (const be of [0.01, 0.05, 0.15]) for (const ph of [0.9, 0.95, 0.98]) HOLT_GRID.push([al, be, ph]);
function mHolt(y: number[], T: number): Fn {
  const a = Math.max(1, T - WIN);
  let best: { sse: number; l: number; b: number; ph: number; p: number[] } | null = null;
  for (const [al, be, ph] of HOLT_GRID) {
    let l = y[a], b = y[a] - y[a - 1], sse = 0;
    for (let t = a + 1; t <= T; t++) {
      const f = l + ph * b, e = y[t] - f; sse += e * e;
      const ln = al * y[t] + (1 - al) * (l + ph * b);
      b = be * (ln - l) + (1 - be) * ph * b; l = ln;
    }
    if (!best || sse < best.sse) best = { sse, l, b, ph, p: [al, be, ph] };
  }
  const { l, b, ph } = best!;
  return h => { let s = 0, p = 1; for (let k = 1; k <= h; k++) { p *= ph; s += p; } return l + s * b; };
}

function mAR1(y: number[], T: number): Fn {
  const a = Math.max(2, T - WIN);
  let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0;
  for (let t = a; t <= T; t++) { const x = y[t - 1] - y[t - 2], z = y[t] - y[t - 1]; sx += x; sy += z; sxx += x * x; sxy += x * z; n++; }
  const den = n * sxx - sx * sx;
  let phi = den > 1e-18 ? (n * sxy - sx * sy) / den : 0; phi = Math.max(-0.95, Math.min(0.95, phi));
  const c = (sy - phi * sx) / n;
  const last = y[T] - y[T - 1];
  return h => { let r = last, s = y[T]; for (let k = 0; k < h; k++) { r = c + phi * r; s += r; } return s; };
}

function mPPP(y: number[], T: number, m: Macro): Fn { const g = Math.log((1 + m.pi) / (1 + (m.usPi ?? US.pi))); return h => y[T] + g * h / SPY; }
function mUIP(y: number[], T: number, m: Macro): Fn { const g = Math.log((1 + m.i) / (1 + (m.usI ?? US.i))); return h => y[T] + g * Math.min(h, 3 * SPY) / SPY; }

const FIT: Record<ModelKey, (y: number[], T: number, m: Macro) => Fn> = { rw: mRW, drift: mDrift, holt: mHolt, ar1: mAR1, ppp: mPPP, uip: mUIP };

// độ dao động mỗi phiên: trung bình EWMA (λ = 0,94) và độ lệch chuẩn 252 phiên, để dải không quá hẹp khi vừa êm
function sigmaAt(y: number[], T: number) {
  const a = Math.max(1, T - SPY); let s = 0, s2 = 0, n = 0, ew: number | null = null;
  for (let t = a; t <= T; t++) { const r = y[t] - y[t - 1]; s += r; s2 += r * r; n++; ew = ew == null ? r * r : 0.94 * ew + 0.06 * r * r; }
  const sd = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
  return Math.max(1e-5, (sd + Math.sqrt(ew!)) / 2);
}

type Weights = Partial<Record<ModelKey, number>>;
function weightsFor(rmse: Partial<Record<ModelKey, number | null>>, h: number): Weights {
  if (h >= SPY) return { ppp: 0.6, uip: 0.2, rw: 0.2 }; // dài hạn: tỷ trọng cố định theo lý thuyết
  const w: Weights = {}; let s = 0;
  for (const md of MODELS) { const e = rmse[md.k]; if (e == null || !isFinite(e)) continue; w[md.k] = 1 / Math.max(e, 1e-9); s += w[md.k]!; }
  if (!s) { MODELS.forEach(md => { w[md.k] = 1 / MODELS.length; }); return w; }
  for (const k of Object.keys(w) as ModelKey[]) w[k]! /= s; return w;
}

type Fits = Record<ModelKey, Fn>;
function mix(fs: Fits, w: Weights, h: number) { let s = 0, ws = 0; for (const k of Object.keys(w) as ModelKey[]) { s += w[k]! * fs[k](h); ws += w[k]!; } return s / ws; }
function spread(fs: Fits, h: number) { const v = MODELS.map(md => fs[md.k](h)); const mu = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length); }
function bandAt(fs: Fits, y: number[], T: number, h: number, center: number): Band {
  const sd = Math.sqrt(sigmaAt(y, T) ** 2 * h + spread(fs, h) ** 2);
  return { lo80: Math.exp(center - Z80 * sd), hi80: Math.exp(center + Z80 * sd), lo95: Math.exp(center - Z95 * sd), hi95: Math.exp(center + Z95 * sd) };
}

/* ---------- kiểm định ngược: 12 thời điểm, mỗi tháng một điểm, chỉ dùng dữ liệu đến thời điểm đó ---------- */
function backtest(y: number[], m: Macro, h: number) {
  const T = y.length - 1, rows: { o: number; fs: Fits; act: number }[] = [];
  for (let k = ORIGINS - 1; k >= 0; k--) {
    const o = T - h - k * STEP; if (o < WIN + 2) continue;
    const fs = {} as Fits; MODELS.forEach(md => { fs[md.k] = FIT[md.k](y, o, m); });
    rows.push({ o, fs, act: y[o + h] });
  }
  const err = {} as Record<ModelKey | 'ens', number[]>; MODELS.forEach(md => { err[md.k] = []; }); err.ens = [];
  let c80 = 0, c95 = 0;
  rows.forEach((r, j) => {
    MODELS.forEach(md => err[md.k].push(r.fs[md.k](h) - r.act));
    // Ensemble trong kiểm định ngược chỉ dùng sai số của các thời điểm trước đó, không nhìn trước
    const prev: Partial<Record<ModelKey, number>> = {}; MODELS.forEach(md => { const e = err[md.k].slice(0, j); prev[md.k] = e.length ? Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length) : 1; });
    const w = weightsFor(prev, h), c = mix(r.fs, w, h);
    err.ens.push(c - r.act);
    const b = bandAt(r.fs, y, r.o, h, c), A = Math.exp(r.act);
    if (A >= b.lo80 && A <= b.hi80) c80++; if (A >= b.lo95 && A <= b.hi95) c95++;
  });
  const stat: Partial<Record<ModelKey | 'ens', ModelStat | null>> = {};
  for (const k of Object.keys(err) as (ModelKey | 'ens')[]) {
    const e = err[k]; if (!e.length) { stat[k] = null; continue; }
    const rmse = Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length);
    const mape = e.reduce((a, b) => a + Math.abs(Math.exp(b) - 1), 0) / e.length * 100; // |F/A − 1|
    stat[k] = { rmse, mape };
  }
  const rwR = stat.rw ? stat.rw.rmse : null;
  for (const k of Object.keys(stat) as (ModelKey | 'ens')[]) { const x = stat[k]; if (x) x.theil = rwR != null && rwR > 1e-12 ? x.rmse / rwR : 1; }
  return { n: rows.length, stat, cov80: rows.length ? c80 / rows.length * 100 : null, cov95: rows.length ? c95 / rows.length * 100 : null };
}

/* ---------- chạy đủ cho một chuỗi ----------
   input: { id, name, cur, dec, i, pi, dates: [ms...], vals: [tỷ giá...] } theo phiên, cũ đến mới */
export function runForecast(input: ForecastInput): ForecastResult {
  const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
  // Lưu ý: m chỉ gồm i, pi của thị trường nên PPP, UIP dùng lãi suất, lạm phát USD mặc định (US), giữ nguyên như bản đang chạy
  const y = input.vals.map(Math.log), T = y.length - 1, m: Macro = { i: input.i, pi: input.pi };
  const last = input.dates[T], HZ = calHorizons(last, input.years);
  const fs = {} as Fits; MODELS.forEach(md => { fs[md.k] = FIT[md.k](y, T, m); });
  const hz = HZ.map((H): HorizonResult => {
    const bt = backtest(y, m, H.h), st = bt.stat, rm: Partial<Record<ModelKey, number | null>> = {}; MODELS.forEach(md => { rm[md.k] = st[md.k]?.rmse ?? null; });
    const w = weightsFor(rm, H.h), c = mix(fs, w, H.h), b = bandAt(fs, y, T, H.h, c);
    return {
      ...H, w, ens: Math.exp(c), ...b,
      models: Object.fromEntries(MODELS.map(md => [md.k, Math.exp(fs[md.k](H.h))])) as Record<ModelKey, number>,
      stat: st, cov80: bt.cov80, cov95: bt.cov95, n: bt.n,
    };
  });
  const wOf = (h: number) => { let best = hz[0]; for (const z of hz) if (Math.abs(z.h - h) < Math.abs(best.h - h)) best = z; return best.w; };
  const at = (h: number) => { const c = h ? mix(fs, wOf(h), h) : y[T], b = h ? bandAt(fs, y, T, h, c) : { lo80: Math.exp(y[T]), hi80: Math.exp(y[T]), lo95: Math.exp(y[T]), hi95: Math.exp(y[T]) }; return { ens: Math.exp(c), ...b }; };
  // đường dự báo theo phiên tới mốc xa nhất, khoảng 200 điểm để vẽ
  const maxH = hz[hz.length - 1].h, stp = Math.max(5, Math.round(maxH / 200)), path: PathPoint[] = [];
  for (let h = 0; h <= maxH; h += stp) path.push({ h, t: addSessions(last, h), ...at(h), ...Object.fromEntries(MODELS.map(md => [md.k, Math.exp(fs[md.k](h))])) } as PathPoint);
  // từng ngày còn lại trong tháng (cuối tuần lấy phiên gần nhất trước đó, QT06)
  const days: DayPoint[] = [], ld = new Date(last), end = new Date(ld.getFullYear(), ld.getMonth() + 1, 0).getTime();
  for (let d = new Date(last); ;) { d.setDate(d.getDate() + 1); if (d.getTime() > end) break; const h = sessionsTo(last, d.getTime()); const w = d.getDay(); days.push({ t: d.getTime(), h, wk: w === 0 || w === 6, ...at(h) }); }
  const sig = sigmaAt(y, T);
  const ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
  return { id: input.id, last: Math.exp(y[T]), lastT: last, n: y.length, volYear: sig * Math.sqrt(SPY) * 100, hz, path, days, ms, assume: { i: input.i, pi: input.pi, usI: input.usI ?? US.i, usPi: input.usPi ?? US.pi } };
}

// cộng h phiên (bỏ thứ Bảy, Chủ nhật) vào một ngày, trả mốc thời gian ms
export function addSessions(ms: number, h: number) {
  const d = new Date(ms); let k = 0;
  while (k < h) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) k++; }
  return d.getTime();
}
