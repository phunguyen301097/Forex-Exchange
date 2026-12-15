// Module Tham số hệ thống: tham số (giờ chốt phiên, chu kỳ bot, dự báo, mật khẩu…) và ngưỡng cảnh báo.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { SettingsRepository } from './infrastructure/settings.repository.js';
import { SettingsService, type ActiveUsers } from './application/settings.service.js';
import { settingsRoutes } from './http/routes.js';

export { mergeSettings, DEFAULT_PARAMS, DEFAULT_THR } from './domain/defaults.js';
export type { SettingsService } from './application/settings.service.js';

export function createSettingsModule(deps: { db: Executor; audit: AuditTrail; users: ActiveUsers }) {
  const repo = new SettingsRepository(deps.db);
  const service = new SettingsService(repo, deps.audit, deps.users);
  return { service, repo, routes: settingsRoutes(service) };
}
