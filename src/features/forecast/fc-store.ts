// Kho kết quả dự báo dùng chung cho các màn. Chạy trong Web Worker khi trình duyệt hỗ trợ.
// Mỗi thị trường có chuỗi dự báo giá niêm yết trung bình (khóa "vn") và, nếu có, giá tự do (khóa "la:fr").
import { useEffect, useState } from 'react';
import { M, MP, D, N, isWk, historyReady, loadHistory } from '../../core/store/data.ts';
import type { MarketView } from '../../core/store/data.ts';
import { runForecast } from '../../../shared/forecast/index.ts';
import type { ForecastInput, ForecastResult } from '../../../shared/forecast/index.ts';
import { CFG } from '../../core/config.ts';

export type SeriesKind = 'mid' | 'fr';

export function inputFor(m: MarketView, kind: SeriesKind = 'mid'): ForecastInput {
  const ser = (kind === 'fr' ? m.fr : m.mid) || [], dates: number[] = [], vals: number[] = [];
  for (let i = 0; i < N; i++) { const v = ser[i]; if (!isWk(i) && v != null && v > 0) { dates.push(D[i].getTime()); vals.push(v); } }
  return { id: kind === 'fr' ? m.id + ':fr' : m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, usI: CFG.forecast.usI, usPi: CFG.forecast.usPi, dates, vals, years: CFG.forecast.yearsAhead };
}
// cần đủ số phiên mới dự báo (tham số Quản trị), thiếu thì bỏ qua thị trường đó
export const enough = (m: MarketView, kind: SeriesKind = 'mid') => inputFor(m, kind).vals.length >= (CFG.forecast.minPoints || 60);
const inputsFor = (ids: string[]) => ids.flatMap(id => { const m = MP[id]; return [...(enough(m) ? [inputFor(m)] : []), ...(m.fr && enough(m, 'fr') ? [inputFor(m, 'fr')] : [])]; });

const FC: Record<string, ForecastResult> = {};
let at: Date | null = null, pending: Promise<ForecastResult[]> | null = null, worker: Worker | false | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

function makeWorker(): Worker | false {
  if (worker !== null) return worker;
  try { worker = typeof Worker !== 'undefined' ? new Worker(new URL('./forecast.worker.ts', import.meta.url), { type: 'module' }) : false; }
  catch { worker = false; }
  return worker;
}

// chạy lại dự báo cho các thị trường; trả Promise khi xong
export function runAll(ids: string[] = M.map(m => m.id)): Promise<ForecastResult[]> {
  if (pending) return pending;
  // dự báo cần đủ chuỗi lịch sử: chờ tải xong phần lịch sử cũ rồi mới chạy
  if (!historyReady()) {
    pending = loadHistory().then((): Promise<ForecastResult[]> => { pending = null; return runAll(ids); }, (): ForecastResult[] => { pending = null; emit(); return []; });
    emit();
    return pending;
  }
  const inputs = inputsFor(ids);
  const w = makeWorker();
  pending = new Promise<ForecastResult[]>(resolve => {
    const done = (out: ForecastResult[]) => { out.forEach(r => { FC[r.id] = r; }); at = new Date(); pending = null; emit(); resolve(out.filter(r => !r.id.includes(':'))); };
    if (w) {
      const t = setTimeout(() => done(inputs.map(inp => runForecast(inp))), 20000); // dự phòng nếu worker không trả
      w.onmessage = (e: MessageEvent<ForecastResult[]>) => { clearTimeout(t); done(e.data); };
      w.onerror = () => { clearTimeout(t); worker = false; done(inputs.map(inp => runForecast(inp))); };
      w.postMessage({ inputs });
    } else setTimeout(() => done(inputs.map(inp => runForecast(inp))), 0);
  });
  emit();
  return pending;
}

export const getFc = (id: string): ForecastResult | null => FC[id] || null;
// đọc đồng bộ (tính ngay nếu chưa có), dùng cho chỗ cần một con số như gợi ý kế hoạch
export const fcNow = (id: string, kind: SeriesKind = 'mid'): ForecastResult | null => { if (!historyReady()) { loadHistory().catch(() => {}); return null; } const k = kind === 'fr' ? id + ':fr' : id; if (FC[k]) return FC[k]; if (!enough(MP[id], kind)) return null; return (FC[k] = runForecast(inputFor(MP[id], kind))); };
// sau khi tải lại dữ liệu từ máy chủ: bỏ kết quả cũ để tính lại
export const resetFc = () => { for (const k in FC) delete FC[k]; at = null; };

export function useForecast() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(x => x + 1); subs.add(f); if (!at && !pending) runAll(); return () => { subs.delete(f); }; }, []);
  return { fc: FC, busy: !!pending, at, run: runAll };
}
