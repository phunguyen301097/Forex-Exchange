// Module Tham số hệ thống: tham số (giờ chốt phiên, chu kỳ bot, dự báo, mật khẩu…) và ngưỡng cảnh báo.
import type { Executor } from '../../kernel/db/database.js';
import type { EventPublisher } from '../../kernel/events/event-bus.js';
import { SettingsRepository } from './infrastructure/settings.repository.js';
import { SettingsCommands, type ActiveUsers } from './application/commands.js';
import { SettingsQueries } from './application/queries.js';
import { settingsRoutes } from './http/routes.js';
import type { SettingsEvent } from './domain/events.js';

export { mergeSettings, DEFAULT_PARAMS, DEFAULT_THR } from './domain/defaults.js';
export type { SettingsEvent } from './domain/events.js';
export type { ActiveUsers } from './application/commands.js';

export function createSettingsModule(deps: { db: Executor; events: EventPublisher<SettingsEvent>; users: ActiveUsers }) {
  const repo = new SettingsRepository(deps.db);
  const queries = new SettingsQueries(repo);
  return {
    /** Giao diện công khai: đọc tham số; seed cho composition root lúc khởi tạo CSDL. */
    get: (ex?: Executor) => queries.get(ex),
    seed: (t: Executor) => repo.seedDefaults(t),
    routes: settingsRoutes(new SettingsCommands(repo, deps.events, deps.users, deps.db)),
  };
}
