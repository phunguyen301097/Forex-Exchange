// Module Người dùng và đăng nhập (TN15): tài khoản, phiên, phân quyền theo vai trò.
import type { Database } from '../../kernel/db/database.js';
import type { EventPublisher } from '../../kernel/events/event-bus.js';
import type { Req } from '../../kernel/http/router.js';
import { SessionRepository, UserRepository } from './infrastructure/user.repository.js';
import { AuthCommands, type AuthPolicy } from './application/auth.commands.js';
import { UserCommands } from './application/users.commands.js';
import { UserQueries } from './application/users.queries.js';
import { authRoutes, userRoutes, tokenOf } from './http/routes.js';
import type { IdentityEvent } from './domain/events.js';

export type { AuthPolicy } from './application/auth.commands.js';
export type { IdentityEvent } from './domain/events.js';

export function createIdentityModule(deps: { db: Database; events: EventPublisher<IdentityEvent>; policy: AuthPolicy }) {
  const users = new UserRepository(deps.db);
  const sessions = new SessionRepository(deps.db);
  const queries = new UserQueries(users, sessions);
  const auth = new AuthCommands(users, sessions, deps.policy, queries, deps.events, deps.db);
  const admin = new UserCommands(deps.db, users, sessions, deps.events);
  return {
    /** Cổng cho module khác: danh sách tài khoản đang hoạt động. */
    activeIds: () => queries.activeIds(),
    authenticate: (req: Req) => queries.userOfToken(tokenOf(req)),
    ensureAdmin: () => admin.ensureAdmin(),
    routes: [...authRoutes(auth, queries), ...userRoutes(admin, queries)],
  };
}
