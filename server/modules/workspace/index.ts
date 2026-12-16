// Module Không gian làm việc: read model "dữ liệu ban đầu" (GET bootstrap), phía đọc của CQRS.
import type { Executor } from '../../kernel/db/database.js';
import { BootstrapReadModel } from './infrastructure/bootstrap.read-model.js';
import { WorkspaceQueries, type WorkspaceDeps } from './application/queries.js';
import { workspaceRoutes } from './http/routes.js';

export function createWorkspaceModule(deps: WorkspaceDeps & { db: Executor }) {
  return { routes: workspaceRoutes(new WorkspaceQueries(new BootstrapReadModel(deps.db), deps)) };
}
