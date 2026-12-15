// Kho kết quả dự báo dùng chung cho các màn. Chạy trong Web Worker khi trình duyệt hỗ trợ.
// Mỗi thị trường có chuỗi dự báo giá niêm yết trung bình (khóa "vn") và, nếu có, giá tự do (khóa "la:fr").
import { useEffect, useState } from 'react';
import { M, MP, D, N, isWk, historyReady, loadHistory } from './data.js';
import { runForecast } from '../shared/forecast/engine.js';
import { CFG } from './config.js';

export function inputFor(m, kind = 'mid') {
  const ser = kind === 'fr' ? m.fr : m.mid, dates = [], vals = [];
  for (let i = 0; i < N; i++) if (!isWk(i) && ser[i] != null && ser[i] > 0) { dates.push(D[i].getTime()); vals.push(ser[i]); }
  return { id: kind === 'fr' ? m.id + ':fr' : m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, usI: CFG.forecast.usI, usPi: CFG.forecast.usPi, dates, vals, years: CFG.forecast.yearsAhead };
}
// cần đủ số phiên mới dự báo (tham số Quản trị), thiếu thì bỏ qua thị trường đó
export const enough = (m, kind = 'mid') => inputFor(m, kind).vals.length >= (CFG.forecast.minPoints || 60);
const inputsFor = ids => ids.flatMap(id => { const m = MP[id]; return [...(enough(m) ? [inputFor(m)] : []), ...(m.fr && enough(m, 'fr') ? [inputFor(m, 'fr')] : [])]; });

const FC = {}; let at = null, pending = null, worker = null;
const subs = new Set();
const emit = () => subs.forEach(f => f());

function makeWorker() {
  if (worker !== null) return worker;
  try { worker = typeof Worker !== 'undefined' ? new Worker(new URL('./forecast.worker.js', import.meta.url), { type: 'module' }) : false; }
  catch { worker = false; }
  return worker;
}

// chạy lại dự báo cho các thị trường; trả Promise khi xong
export function runAll(ids = M.map(m => m.id)) {
  if (pending) return pending;
  // dự báo cần đủ chuỗi lịch sử: chờ tải xong phần lịch sử cũ rồi mới chạy
  if (!historyReady()) {
    pending = loadHistory().then(() => { pending = null; return runAll(ids); }, () => { pending = null; emit(); return []; });
    emit();
    return pending;
  }
  const inputs = inputsFor(ids);
  const w = makeWorker();
  pending = new Promise(resolve => {
    const done = out => { out.forEach(r => { FC[r.id] = r; }); at = new Date(); pending = null; emit(); resolve(out.filter(r => !r.id.includes(':'))); };
    if (w) {
      const t = setTimeout(() => done(inputs.map(inp => runForecast(inp))), 20000); // dự phòng nếu worker không trả
      w.onmessage = e => { clearTimeout(t); done(e.data); };
      w.onerror = () => { clearTimeout(t); worker = false; done(inputs.map(inp => runForecast(inp))); };
      w.postMessage({ inputs });
    } else setTimeout(() => done(inputs.map(inp => runForecast(inp))), 0);
  });
  emit();
  return pending;
}

export const getFc = id => FC[id] || null;
// đọc đồng bộ (tính ngay nếu chưa có), dùng cho chỗ cần một con số như gợi ý kế hoạch
export const fcNow = (id, kind = 'mid') => { if (!historyReady()) { loadHistory().catch(() => {}); return null; } const k = kind === 'fr' ? id + ':fr' : id; if (FC[k]) return FC[k]; if (!enough(MP[id], kind)) return null; return (FC[k] = runForecast(inputFor(MP[id], kind))); };
// sau khi tải lại dữ liệu từ máy chủ: bỏ kết quả cũ để tính lại
export const resetFc = () => { for (const k in FC) delete FC[k]; at = null; };

export function useForecast() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(x => x + 1); subs.add(f); if (!at && !pending) runAll(); return () => subs.delete(f); }, []);
  return { fc: FC, busy: !!pending, at, run: runAll };
}
