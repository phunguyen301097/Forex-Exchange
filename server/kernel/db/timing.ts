// Đo thời gian theo từng yêu cầu API (Server-Timing): số câu truy vấn, tổng thời gian chờ CSDL,
// câu nhanh nhất (≈ độ trễ mạng tới CSDL) và thời gian từng giai đoạn.
import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestTiming {
  n: number;
  db: number;
  min: number;
  ph: Record<string, number>;
  cold: boolean;
}

export const timing = new AsyncLocalStorage<RequestTiming>();

export async function timed<T>(run: () => Promise<T>): Promise<T> {
  const s = timing.getStore();
  if (!s) return run();
  const t0 = performance.now();
  try {
    return await run();
  } finally {
    const ms = performance.now() - t0;
    s.n++;
    s.db += ms;
    if (ms < s.min) s.min = ms;
  }
}
