// Module Dự báo (TN10, TN11): chốt phiên bản kế hoạch phần mềm dự báo (tay hoặc tự động đầu tháng), ghi lượt chạy dự báo.
// Phía đọc (các phiên bản, lượt chạy) nằm trong read model bootstrap của module workspace.
import { ForecastRepository } from './infrastructure/forecast.repository.js';
import { ForecastCommands, type ForecastDeps } from './application/commands.js';
import { forecastRoutes } from './http/routes.js';

export type { ForecastEvent } from './domain/events.js';
export { dailySeries } from './domain/series.js';

export function createForecastModule(deps: ForecastDeps) {
  const c = new ForecastCommands(new ForecastRepository(deps.db), deps);
  return { autoLock: (now?: Date) => c.autoLock(now), routes: forecastRoutes(c) };
}
