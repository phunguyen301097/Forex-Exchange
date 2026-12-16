import { route } from '../../../kernel/http/router.js';
import type { WorkspaceQueries } from '../application/queries.js';

export const workspaceRoutes = (q: WorkspaceQueries) => [route('GET', 'bootstrap', 'view', ({ user, waitUntil }) => q.bootstrap(user, waitUntil))];
