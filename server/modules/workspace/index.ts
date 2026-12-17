// Module Không gian làm việc: read model "dữ liệu ban đầu" (GET bootstrap), phía đọc của CQRS.
import type { Executor } from '../../kernel/db/database.js';
import { BootstrapReadModel } from './infrastructure/bootstrap.read-model.js';
import { WorkspaceQueries, type WorkspaceDeps } from './application/queries.js';
import { workspaceRoutes } from './http/routes.js';

export function createWorkspaceModule(deps: WorkspaceDeps & { db: Executor }) {
  const rm = new BootstrapReadModel(deps.db);
  const q = new WorkspaceQueries(rm, deps);
  return {
    routes: workspaceRoutes(q),
    /** Cổng cho chế độ xem công khai: nến trong ngày và ngày sớm nhất có số. */
    dayCandles: (from: string) => q.candles(from),
    firstRate: () => rm.firstRate(),
  };
}
