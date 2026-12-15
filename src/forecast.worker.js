// Web Worker: chạy bộ dự báo ngoài luồng giao diện để trang không bị đứng.
import { runForecast } from './forecast.js';
self.onmessage = e => {
  const { inputs } = e.data;
  const out = inputs.map(inp => runForecast(inp));
  self.postMessage(out);
};
