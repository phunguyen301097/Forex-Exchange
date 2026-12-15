// Module Người dùng và đăng nhập (TN15): tài khoản, phiên, phân quyền theo vai trò.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Database } from '../../kernel/db/database.js';
import type { Req } from '../../kernel/http/router.js';
import { SessionRepository, UserRepository } from './infrastructure/user.repository.js';
import { AuthService, type AuthPolicy } from './application/auth.service.js';
import { UserAdminService } from './application/user-admin.service.js';
import { authRoutes, userRoutes, tokenOf } from './http/routes.js';

export type { AuthPolicy } from './application/auth.service.js';

export function createIdentityModule(deps: { db: Database; audit: AuditTrail; policy: AuthPolicy }) {
  const users = new UserRepository(deps.db);
  const sessions = new SessionRepository(deps.db);
  const auth = new AuthService(users, sessions, deps.policy, deps.audit);
  const admin = new UserAdminService(deps.db, users, sessions, deps.audit);
  return {
    /** Cổng cho module khác: danh sách tài khoản đang hoạt động. */
    activeUsers: { activeIds: () => users.activeIds() },
    authenticate: (req: Req) => auth.userOfToken(tokenOf(req)),
    ensureAdmin: () => admin.ensureAdmin(),
    routes: [...authRoutes(auth), ...userRoutes(admin)],
  };
}
