// Module Nhập tay (TN13, ĐX1, ĐX2): chuyên viên nhập hoặc sửa số, lưu vết số cũ, số mới, lý do;
// nhập số đối chiếu khi chạy song song bot với nhập tay.
import { EditRepository } from './infrastructure/edit.repository.js';
import { ManualEntryCommands } from './application/commands.js';
import { ManualEntryQueries } from './application/queries.js';
import { manualEntryRoutes } from './http/routes.js';
import type { ManualEntryDeps } from './application/ports.js';

export type { ManualEntryEvent } from './domain/events.js';
export type { ManualEntryDeps } from './application/ports.js';

export function createManualEntryModule(deps: ManualEntryDeps) {
  const repo = new EditRepository(deps.db);
  return { routes: manualEntryRoutes(new ManualEntryCommands(repo, deps), new ManualEntryQueries(repo, deps)) };
}
