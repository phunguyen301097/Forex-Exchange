// Kho kết quả dự báo dùng chung cho các màn. Chạy trong Web Worker khi trình duyệt hỗ trợ.
import { useEffect, useState } from 'react';
import { M, MP, D, N, isWk } from './data.js';
import { runForecast } from './forecast.js';

export const PATH_MONTHS = 24;
export function inputFor(m) {
  const dates = [], vals = [];
  for (let i = 0; i < N; i++) if (!isWk(i)) { dates.push(D[i].getTime()); vals.push(m.mid[i]); }
  return { id: m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, dates, vals };
}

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
  const inputs = ids.map(id => inputFor(MP[id]));
  const w = makeWorker();
  pending = new Promise(resolve => {
    const done = out => { out.forEach(r => { FC[r.id] = r; }); at = new Date(); pending = null; emit(); resolve(out); };
    if (w) {
      const t = setTimeout(() => done(inputs.map(inp => runForecast(inp, PATH_MONTHS))), 15000); // dự phòng nếu worker không trả
      w.onmessage = e => { clearTimeout(t); done(e.data); };
      w.onerror = () => { clearTimeout(t); worker = false; done(inputs.map(inp => runForecast(inp, PATH_MONTHS))); };
      w.postMessage({ inputs, months: PATH_MONTHS });
    } else setTimeout(() => done(inputs.map(inp => runForecast(inp, PATH_MONTHS))), 0);
  });
  emit();
  return pending;
}

export const getFc = id => FC[id] || null;
// đọc đồng bộ (tính ngay nếu chưa có), dùng cho chỗ cần một con số như gợi ý kế hoạch
export const fcNow = id => FC[id] || (FC[id] = runForecast(inputFor(MP[id]), PATH_MONTHS));

export function useForecast() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(x => x + 1); subs.add(f); if (!at && !pending) runAll(); return () => subs.delete(f); }, []);
  return { fc: FC, busy: !!pending, at, run: runAll };
}
