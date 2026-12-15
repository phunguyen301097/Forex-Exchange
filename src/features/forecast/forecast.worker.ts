// Web Worker: chạy bộ dự báo ngoài luồng giao diện để trang không bị đứng.
import { runForecast } from '../../../shared/forecast/index.ts';
import type { ForecastInput } from '../../../shared/forecast/index.ts';

self.onmessage = (e: MessageEvent<{ inputs: ForecastInput[] }>) => {
  const { inputs } = e.data;
  const out = inputs.map((inp: ForecastInput) => runForecast(inp));
  self.postMessage(out);
};
