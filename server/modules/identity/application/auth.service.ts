// Use case đăng nhập, đăng xuất, đổi mật khẩu (TN15). Câu báo giữ nguyên như bản cũ.
import type { AuditTrail } from '../../../kernel/audit.js';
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

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly policy: AuthPolicy,
    private readonly audit: AuditTrail,
  ) {}

  /** Người dùng của phiên (cookie đã băm); null nếu phiên hết hạn hoặc tài khoản bị khoá. */
  async userOfToken(token: string | undefined): Promise<CurrentUser | null> {
    if (!token) return null;
    const u = await this.sessions.userByToken(sha256(token));
    return u && u.active ? u : null;
  }

  async login(body: any, ip: string | null, ua: string): Promise<LoginResult> {
    const email = String(body?.email || '').trim().toLowerCase(), pw = String(body?.password || '');
    if (!email || !pw) throw bad('Nhập email và mật khẩu');
    const A = await this.policy.authParams();
    const u = await this.users.byEmailForLogin(email);
    const fail = 'Email hoặc mật khẩu không đúng';
    if (!u) {
      await this.audit.record({ actor: null, type: 'Đăng nhập', action: `Đăng nhập không thành công: ${email}`, ip });
      throw new HttpError(401, fail);
    }
    if (!u.active) {
      await this.audit.record({ actor: u, type: 'Đăng nhập', action: 'Đăng nhập bị từ chối: tài khoản đã khoá', ip });
      throw new HttpError(403, 'Tài khoản đã bị khoá. Liên hệ Quản trị P.KTCN.');
    }
    if (u.locked) throw new HttpError(429, `Đăng nhập sai quá ${A.maxFailed} lần, thử lại sau ${A.lockMinutes} phút`);
    if (!(await verifyPassword(pw, u.pw_hash))) {
      const n = u.failed_count + 1, lock = n >= A.maxFailed;
      await this.users.recordFailedLogin(u.id, lock ? 0 : n, lock, A.lockMinutes);
      await this.audit.record({ actor: u, type: 'Đăng nhập', action: `Đăng nhập sai mật khẩu (lần ${n})`, ip });
      throw new HttpError(401, fail);
    }
    await this.users.recordLogin(u.id);
    const token = newToken();
    await this.sessions.create(sha256(token), u.id, A.sessionHours, ip, (ua || '').slice(0, 200));
    await this.audit.record({ actor: u, type: 'Đăng nhập', action: 'Đăng nhập', ip });
    return { me: meOf(u), token, hours: A.sessionHours };
  }

  async logout(token: string | undefined, ip: string | null) {
    const u = await this.userOfToken(token);
    if (token) await this.sessions.delete(sha256(token));
    if (u) await this.audit.record({ actor: u, type: 'Đăng nhập', action: 'Đăng xuất', ip });
  }

  async changePassword(user: CurrentUser, body: any, ip: string | null) {
    const A = await this.policy.authParams();
    const u = await this.users.passwordHash(user.id);
    if (!(await verifyPassword(String(body?.current || ''), u?.pw_hash))) throw bad('Mật khẩu hiện tại không đúng');
    const p = passwordProblem(body?.next, A.minPasswordLength);
    if (p) throw bad(p);
    if (body.next === body.current) throw bad('Mật khẩu mới phải khác mật khẩu cũ');
    await this.users.setPassword(user.id, await hashPassword(body.next));
    // đăng xuất các phiên khác của chính người này
    await this.sessions.deleteOthers(user.id, user.token_hash);
    await this.audit.record({ actor: user, type: 'Đăng nhập', action: 'Đổi mật khẩu', ip });
    return { ok: true, me: meOf({ ...user, must_change: false }) };
  }
}
