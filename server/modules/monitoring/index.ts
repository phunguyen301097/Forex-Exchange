// Module Giám sát (Quản trị › Tổng quan): chỉ đọc (query), gom từ module nguồn và vài con số tổng.
import type { Database } from '../../kernel/db/database.js';
import { MonitoringReadModel } from './infrastructure/monitoring.read-model.js';
import { MonitoringQueries, type MonitoringDeps } from './application/queries.js';
import { monitoringRoutes } from './http/routes.js';

export function createMonitoringModule(deps: MonitoringDeps & { db: Database }) {
  return { routes: monitoringRoutes(new MonitoringQueries(new MonitoringReadModel(deps.db), deps)) };
}
