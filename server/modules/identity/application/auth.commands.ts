// Use case đăng nhập, đăng xuất, đổi mật khẩu (TN15). Câu báo giữ nguyên như bản cũ.
// Mỗi kết quả phát một sự kiện miền kèm dòng nhật ký (module nhật ký nghe và ghi).
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { Input, LoginInput, ChangePasswordInput } from '../../../../shared/contracts/inputs.js';
import type { IdentityEvent } from '../domain/events.js';
import type { UserQueries } from './users.queries.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import type { Me } from '../../../../shared/contracts/auth.js';
import { meOf, passwordProblem } from '../domain/user.js';
import type { SessionRepository, UserRepository } from '../infrastructure/user.repository.js';
import { hashPassword, newToken, sha256, verifyPassword } from '../infrastructure/crypto.js';

/** Cổng sang module tham số: chính sách đăng nhập hiện hành. */
export interface AuthPolicy {
  authParams(): Promise<{ maxFailed: number; lockMinutes: number; sessionHours: number; minPasswordLength: number }>;
}

export interface LoginResult { me: Me; token: string; hours: number }

export class AuthCommands {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly policy: AuthPolicy,
    private readonly session: Pick<UserQueries, 'userOfToken'>,
    private readonly events: EventPublisher<IdentityEvent>,
    private readonly db: Executor,
  ) {}
  private publish(e: IdentityEvent) { return this.events.publish(e, this.db); }


  async login({ email, password: pw }: Input<typeof LoginInput>, ip: string | null, ua: string): Promise<LoginResult> {
    const A = await this.policy.authParams();
    const u = await this.users.byEmailForLogin(email);
    const fail = 'Email hoặc mật khẩu không đúng';
    if (!u) {
      await this.publish({ type: 'LoginFailed', reason: 'unknown', audit: { actor: null, type: 'Đăng nhập', action: `Đăng nhập không thành công: ${email}`, ip } });
      throw new HttpError(401, fail);
    }
    if (!u.active) {
      await this.publish({ type: 'LoginFailed', reason: 'inactive', audit: { actor: u, type: 'Đăng nhập', action: 'Đăng nhập bị từ chối: tài khoản đã khoá', ip } });
      throw new HttpError(403, 'Tài khoản đã bị khoá. Liên hệ Quản trị P.KTCN.');
    }
    if (u.locked) throw new HttpError(429, `Đăng nhập sai quá ${A.maxFailed} lần, thử lại sau ${A.lockMinutes} phút`);
    if (!(await verifyPassword(pw, u.pw_hash))) {
      const n = u.failed_count + 1, lock = n >= A.maxFailed;
      await this.users.recordFailedLogin(u.id, lock ? 0 : n, lock, A.lockMinutes);
      await this.publish({ type: 'LoginFailed', reason: 'password', audit: { actor: u, type: 'Đăng nhập', action: `Đăng nhập sai mật khẩu (lần ${n})`, ip } });
      throw new HttpError(401, fail);
    }
    await this.users.recordLogin(u.id);
    const token = newToken();
    await this.sessions.create(sha256(token), u.id, A.sessionHours, ip, (ua || '').slice(0, 200));
    await this.publish({ type: 'LoginSucceeded', userId: u.id, audit: { actor: u, type: 'Đăng nhập', action: 'Đăng nhập', ip } });
    return { me: meOf(u), token, hours: A.sessionHours };
  }

  async logout(token: string | undefined, ip: string | null) {
    const u = await this.session.userOfToken(token);
    if (token) await this.sessions.delete(sha256(token));
    if (u) await this.publish({ type: 'LoggedOut', userId: u.id, audit: { actor: u, type: 'Đăng nhập', action: 'Đăng xuất', ip } });
  }

  async changePassword(user: CurrentUser, { current, next }: Input<typeof ChangePasswordInput>, ip: string | null) {
    const A = await this.policy.authParams();
    const u = await this.users.passwordHash(user.id);
    if (!(await verifyPassword(current, u?.pw_hash))) throw bad('Mật khẩu hiện tại không đúng');
    const p = passwordProblem(next, A.minPasswordLength);
    if (p) throw bad(p);
    if (next === current) throw bad('Mật khẩu mới phải khác mật khẩu cũ');
    await this.users.setPassword(user.id, await hashPassword(next as string));
    // đăng xuất các phiên khác của chính người này
    await this.sessions.deleteOthers(user.id, user.token_hash);
    await this.publish({ type: 'PasswordChanged', userId: user.id, audit: { actor: user, type: 'Đăng nhập', action: 'Đổi mật khẩu', ip } });
    return { ok: true, me: meOf({ ...user, must_change: false }) };
  }
}
