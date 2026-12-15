// Kho dữ liệu phía trình duyệt, nạp từ máy chủ (GET /api/bootstrap). Không còn dữ liệu giả lập.
// Chuỗi theo ngày lịch từ START đến ngày dữ liệu; ngày nguồn không công bố (cuối tuần, ngày lễ) lấy số của ngày công bố
// gần nhất trước đó (QT06). Mọi mốc lấy từ config.js, không viết cứng.
import { CFG, TODAY, START, Y, MO, ymd, dmy, parseYmd, setStart, applyConfig, hmToMin, vnTime } from './config.js';
import { get } from './api.js';
import { US } from '../shared/forecast/engine.js';
export { TODAY, START, Y, MO } from './config.js';

export const p2 = n => String(n).padStart(2, '0');
const ok = v => v != null && Number.isFinite(v);
export const fmt = (v, d = 0) => (!ok(v) ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const pct = (v, d = 2) => (!ok(v) ? '–' : (v > 0 ? '+' : '') + fmt(v, d) + '%');
export const dstr = t => p2(t.getDate()) + '/' + p2(t.getMonth() + 1) + '/' + t.getFullYear();
export const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const nowHM = () => { const d = new Date(); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };

export const D = [];
export let N = 0, L = -1;
export const dayIdx = (y, m, d) => Math.round((new Date(y, m, d) - START) / 864e5);
export let AUTO_FROM_S = '–';
export const isWk = i => { const w = D[i].getDay(); return w === 0 || w === 6; };

export const M = [];
export const MP = {};
export const SRC = [];
export const HOLIDAYS = [];

// Giờ địa phương của nguồn đổi sang phút theo giờ Việt Nam (có thể quá 24:00 = hôm sau). Dùng múi giờ IANA nên tự tính giờ mùa hè.
const offMin = (tz, at = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map(x => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000);
};
export const tzOff = m => offMin(m.tz);
export const tzLabel = m => { const o = tzOff(m), s = o < 0 ? '−' : '+', a = Math.abs(o); return 'GMT' + s + Math.floor(a / 60) + (a % 60 ? ':' + p2(a % 60) : ''); };
export const toVN = (m, local) => hmToMin(local) + offMin('Asia/Ho_Chi_Minh') - tzOff(m);
export const pubVN = m => toVN(m, m.run || '00:00');

export const QT06 = 'QT06 · Ngày nguồn không công bố tỷ giá cuối ngày (cuối tuần, ngày lễ của nước sở tại) lấy bằng tỷ giá của ngày công bố gần nhất trước đó; cũng là quy ước tỷ giá hạch toán của P.TCKT.';
let HOL_SET = new Set();
export const isHol = (id, i) => HOL_SET.has(id + '|' + ymd(D[i]));
export const noQuote = (id, i) => isWk(i) || isHol(id, i);

export const RN = { viewer: 'Người xem', cv: 'Chuyên viên P.ĐTTC', admin: 'Quản trị P.KTCN' };
// Kho chung: người đang đăng nhập, cảnh báo, lịch sử sửa số, lần chạy dự báo, ngưỡng, ngày nghỉ.
export const S = { me: null, env: '', alerts: [], log: [], runs: [], thr: {}, holidays: [], lastImport: null };
export const FLAG = { auto: 'Tự động', manual: 'Thủ công', history: 'Lịch sử' };

function buildSeries(rows, idx) {
  const n = D.length, mid = new Array(n).fill(null), b = new Array(n).fill(null), s = new Array(n).fill(null), flag = new Array(n).fill(null), src = new Array(n).fill(null);
  const has = new Array(n).fill(false);
  for (const [d, buy, sell, md, f, so] of rows) { const i = idx.get(d); if (i == null) continue; mid[i] = md; b[i] = buy ?? md; s[i] = sell ?? md; flag[i] = FLAG[f] || f; src[i] = so; has[i] = true; }
  // số trước ngày đầu của khoảng xem: lấy dòng cuối trước START để nối tiếp
  let last = null;
  for (const r of rows) { if (r[0] < ymd(D[0])) last = r; else break; }
  let pm = last ? last[3] : null, pb = last ? last[1] ?? last[3] : null, ps = last ? last[2] ?? last[3] : null, psrc = last ? last[5] : null;
  return { mid, b, s, flag, src, has, fill: (id, alertMissing) => {
    for (let i = 0; i < n; i++) {
      if (has[i]) { pm = mid[i]; pb = b[i]; ps = s[i]; psrc = src[i]; continue; }
      if (pm == null) continue;
      mid[i] = pm; b[i] = pb; s[i] = ps; src[i] = psrc;
      flag[i] = noQuote(id, i) ? 'Không niêm yết' : i === n - 1 ? (alertMissing ? 'Lỗi nguồn' : 'Chờ công bố') : 'Lỗi nguồn';
    }
  } };
}

// Lịch sử tỷ giá cũ hơn khoảng tải ban đầu (tham số bootYears): tải sau, qua /api/rates/history, khi trang cần
// (Biểu đồ, Báo cáo, Dự báo, các số dự báo) hoặc khi trình duyệt rảnh. Tải xong thì dựng lại chuỗi và báo các màn vẽ lại.
let LAST_BOOT = null, HIST = null, histP = null;
const histSubs = new Set();
export const historyReady = () => !LAST_BOOT?.loaded?.hasOlder || !!HIST;
export const onHistory = f => { histSubs.add(f); return () => histSubs.delete(f); };
export function loadHistory() {
  if (historyReady()) return Promise.resolve();
  if (!histP) histP = get('rates/history')
    .then(h => { HIST = h; initData(LAST_BOOT); histSubs.forEach(f => f()); })
    .catch(e => { histP = null; throw e; });
  return histP;
}
const withHistory = boot => {
  if (!HIST || HIST.to !== boot.loaded?.from) { HIST = null; histP = null; return boot.rates; }
  const out = {};
  for (const id of new Set([...Object.keys(HIST.rates), ...Object.keys(boot.rates)])) {
    const a = HIST.rates[id] || { listed: [], free: [] }, b = boot.rates[id] || { listed: [], free: [] };
    out[id] = { listed: [...a.listed, ...b.listed], free: [...a.free, ...b.free] };
  }
  return out;
};

// Nạp dữ liệu ban đầu. Gọi lại được (sau mỗi thao tác ghi) để màn hình dùng số mới nhất.
export function initData(boot) {
  LAST_BOOT = boot;
  boot = { ...boot, rates: withHistory(boot) };
  applyConfig(boot);
  US.i = boot.params.forecast.usI ?? US.i; US.pi = boot.params.forecast.usPi ?? US.pi;
  const allRows = Object.values(boot.rates).flatMap(x => [...x.listed, ...x.free]);
  const winStart = new Date(Y - CFG.historyYears + 1, 0, 1);
  let first = null; for (const r of allRows) if (!first || r[0] < first) first = r[0];
  const st = first ? (parseYmd(first) > winStart ? parseYmd(first) : winStart) : new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1);
  setStart(st);
  D.length = 0; for (let d = new Date(st); d <= TODAY; d.setDate(d.getDate() + 1)) D.push(new Date(d));
  N = D.length; L = N - 1;
  const idx = new Map(D.map((d, i) => [ymd(d), i]));
  HOLIDAYS.length = 0; HOLIDAYS.push(...boot.holidays);
  HOL_SET = new Set();
  for (let y = st.getFullYear(); y <= Y + 1; y++) for (const h of boot.holidays) for (const m of h.markets) HOL_SET.add(m + '|' + (h.md ? y + '-' + h.md : h.d));
  const openMissing = new Set(boot.alerts.filter(a => a.open && (a.kind === 'missing' || a.kind === 'free_missing')).map(a => a.market_id + '|' + a.kind));
  const old = { ...MP };
  M.length = 0; for (const k in MP) delete MP[k];
  for (const mk of boot.markets) {
    const listedSrc = boot.sources.find(s => s.market_id === mk.id && s.kind === 'listed');
    const freeSrc = boot.sources.find(s => s.market_id === mk.id && s.kind === 'free');
    const m = old[mk.id] || {};
    for (const k of Object.keys(m)) delete m[k];
    Object.assign(m, {
      id: mk.id, name: mk.name, cur: mk.cur, dec: mk.dec, tz: mk.tz, i: mk.i, pi: mk.pi, intra: mk.intra ? mk.intra_note || 'Nguồn cập nhật nhiều lần trong ngày' : null,
      rule: listedSrc?.rule || mk.rule, src: listedSrc?.name || '–', url: listedSrc?.url || '', run: listedSrc?.run_at, lvl: listedSrc?.lvl, lag: listedSrc?.lag || 0,
      freeSrc: freeSrc?.name || null, freeManual: !!freeSrc?.manual,
    });
    const R = boot.rates[mk.id] || { listed: [], free: [] };
    const ls = buildSeries(R.listed, idx); ls.fill(mk.id, openMissing.has(mk.id + '|missing'));
    m.mid = ls.mid; m.b = ls.b; m.s = ls.s; m.flag = ls.flag.map(f => f || 'Chưa có số'); m.srcs = ls.src; m.has = ls.has;
    if (mk.has_free) {
      const fs = buildSeries(R.free, idx); fs.fill(mk.id, openMissing.has(mk.id + '|free_missing'));
      m.fr = fs.mid; m.frFlag = fs.flag; m.frMissing = !fs.has[L] && !noQuote(mk.id, L);
    } else { m.fr = null; m.frMissing = false; }
    m.ohlc = boot.ohlc[mk.id] ? Object.fromEntries(Object.entries(boot.ohlc[mk.id]).map(([d, v]) => [idx.get(d), v]).filter(([i]) => i != null)) : null;
    m.verAll = boot.plans.filter(p => p.market_id === mk.id).map(p => ({ id: p.id, year: p.year, v: p.v, eff: parseYmd(p.eff), by: p.by_name, note: p.note, vals: p.vals.map(Number), draft: p.draft }));
    m.ver = m.verAll.filter(p => p.year === Y);
    m.fv = boot.fcVersions.map(v => {
      const vals = {}; for (const [k, x] of Object.entries(v.vals[mk.id] || {})) if (+k.slice(0, 4) === Y) vals[+k.slice(5) - 1] = x;
      return { v: v.v, at: parseYmd(v.at), by: v.by_name, how: v.how, vals };
    });
    M.push(m); MP[m.id] = m;
  }
  SRC.length = 0;
  for (const s of boot.sources) SRC.push({ ...s, k: s.id, m: MP[s.market_id], free: s.kind === 'free' });
  const af = Object.values(boot.firstAuto).sort()[0];
  AUTO_FROM_S = af ? dmy(parseYmd(af)) : '–';
  Object.assign(S, { me: boot.me, env: boot.env, alerts: boot.alerts.map(a => ({ ...a, m: a.market_id, ti: a.title, de: a.detail, act: a.action, lvl: a.level, t: vnTime(a.created_at) })), log: boot.edits, runs: boot.runs, thr: boot.thr, holidays: boot.holidays, lastImport: boot.lastImport, today: boot.today, serverNow: boot.serverNow });
}

// Tải lại dữ liệu từ máy chủ sau một thao tác ghi; bump() để vẽ lại.
export async function refresh() {
  initData(await get('bootstrap'));
}

export const buy = (m, i) => m.b[i];
export const sell = (m, i) => m.s[i];
export const val = (m, i, k) => (k === 'buy' ? buy(m, i) : k === 'sell' ? sell(m, i) : m.mid[i]);
export const srcAt = (m, i) => m.srcs[i] || m.src;
// Kế hoạch VTG: phiên bản đã ban hành có hiệu lực gần nhất tính đến ngày dt
export const verAt = (m, dt) => { let r = null; for (const v of m.ver) if (!v.draft && v.eff <= dt) r = v; return r || m.ver.find(v => !v.draft) || null; };
export const planAt = (m, i) => { const dt = D[i]; if (dt.getFullYear() !== Y) return null; const v = verAt(m, dt); return v ? v.vals[dt.getMonth()] : null; };
// Tỷ giá thực tế cuối tháng (tháng đang chạy lấy số mới nhất) và kế hoạch cuối tháng, theo đề xuất P.ĐTTC
export const endOf = mo => Math.min(L, dayIdx(Y, mo + 1, 1) - 1);
export const actualEnd = (m, mo) => (endOf(mo) >= 0 ? m.mid[endOf(mo)] : null);
export const vtgPlanEnd = (m, mo) => { const v = verAt(m, new Date(Y, mo, 1)); return v ? v.vals[mo] : null; };
// phiên bản kế hoạch dự báo mặc định của một tháng: bản chốt gần nhất tính đến ngày đầu tháng
export const fvDefault = (m, mo) => { let r = null; for (const v of m.fv) if (v.at <= new Date(Y, mo, 1) && v.vals[mo] != null) r = v; if (!r) for (const v of m.fv) if (v.vals[mo] != null) { r = v; break; } return r; };
export const fvPlanEnd = (m, mo, vno) => { const v = vno ? m.fv.find(x => x.v === vno) : fvDefault(m, mo); return v && v.vals[mo] != null ? { v: v.v, val: v.vals[mo] } : null; };
export const firstOf = (y, mo) => { let i = dayIdx(y, mo, 1); while (i < L && isWk(i)) i++; return i; };
export const freeDev = (m, i) => (m.fr && ok(m.fr[i]) && ok(m.mid[i]) ? (m.fr[i] / m.mid[i] - 1) * 100 : null);
export const monthAvg = (m, ser, mo) => { const a = Math.max(0, dayIdx(Y, mo, 1)), b = Math.min(L, dayIdx(Y, mo + 1, 1) - 1); let s = 0, c = 0; for (let i = a; i <= b; i++) if (!isWk(i) && ok(ser[i])) { s += ser[i]; c++; } return { avg: c ? s / c : null, a, b }; };
export const flagColor = f => ({ 'Tự động': 'success', 'Lịch sử': 'default', 'Không niêm yết': 'default', 'Thủ công': 'processing', 'Lỗi nguồn': 'error', 'Chờ công bố': 'warning', 'Chờ nhập tay': 'warning', 'Chưa có số': 'default' }[f] || 'default');
// chỉ số ngày có số cách ngày i đúng một năm (tìm ngày gần nhất không quá i - 365)
export const yearAgo = i => (i - 365 >= 0 ? i - 365 : null);
