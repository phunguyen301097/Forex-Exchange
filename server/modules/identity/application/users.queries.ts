// Query của module người dùng: danh sách tài khoản (Quản trị), người dùng của phiên.
import type { CurrentUser } from '../../../kernel/http/router.js';
import type { SessionRepository, UserRepository } from '../infrastructure/user.repository.js';
import { sha256 } from '../infrastructure/crypto.js';

export class UserQueries {
  constructor(private readonly users: UserRepository, private readonly sessions: SessionRepository) {}
  list() { return this.users.list(); }
  activeIds() { return this.users.activeIds(); }
  /** Người dùng của phiên (cookie đã băm); null nếu phiên hết hạn hoặc tài khoản bị khoá. */
  async userOfToken(token: string | undefined): Promise<CurrentUser | null> {
    if (!token) return null;
    const u = await this.sessions.userByToken(sha256(token));
    return u && u.active ? u : null;
  }
}
