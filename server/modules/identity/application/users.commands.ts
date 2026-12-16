// Command quản lý người dùng của Quản trị P.KTCN (TN15): thêm, sửa vai trò, khoá/mở, đặt lại mật khẩu.
import type { Database } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { AuditEntry } from '../../../kernel/audit.js';
import type { Input, CreateUserInput, UpdateUserInput } from '../../../../shared/contracts/inputs.js';
import type { IdentityEvent } from '../domain/events.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { ROLES, type Role } from '../../../../shared/contracts/auth.js';
import { SessionRepository, UserRepository } from '../infrastructure/user.repository.js';
import { hashPassword, tempPassword } from '../infrastructure/crypto.js';

export class UserCommands {
  constructor(private readonly db: Database, private readonly users: UserRepository, private readonly sessions: SessionRepository, private readonly events: EventPublisher<IdentityEvent>) {}

  /** Command */
  async create(actor: CurrentUser, { email, name, unit, role }: Input<typeof CreateUserInput>, ip: string | null) {
    if (await this.users.emailExists(email)) throw new HttpError(409, 'Email này đã có tài khoản');
    const pw = tempPassword();
    const r = await this.users.insert({ email, name, unit, role, pwHash: await hashPassword(pw) });
    await this.events.publish({ type: 'UserCreated', userId: r.id, audit: { actor, type: 'Người dùng', action: `Thêm người dùng ${name} (${ROLES[role]})`, detail: { email }, ip } }, this.db);
    return { id: r.id, tempPassword: pw };
  }

  /** Command: các thay đổi, việc huỷ phiên và nhật ký chạy trong một giao dịch. */
  async update(actor: CurrentUser, id: number, body: Input<typeof UpdateUserInput>, ip: string | null) {
    const u = await this.users.byId(id);
    if (!u) throw new HttpError(404, 'Không có người dùng này');
    const role: Role = body.role ?? u.role;
    const active = body.active ?? u.active;
    if (u.role === 'admin' && (role !== 'admin' || !active) && (await this.users.countActiveAdmins(u.id)) === 0) throw bad('Cần giữ ít nhất một Quản trị đang hoạt động');
    const name = body.name || u.name, unit = body.unit ?? u.unit;
    await this.db.tx(async t => {
      await this.users.update(u.id, { role, active, name, unit, unlock: body.unlock }, t);
      if (!active || role !== u.role) await this.sessions.deleteAll(u.id, t);
      const acts: string[] = [];
      if (role !== u.role) acts.push(`Đổi vai trò ${u.name} thành ${ROLES[role]}`);
      if (active !== u.active) acts.push(`${active ? 'Mở' : 'Khoá'} tài khoản ${u.name}`);
      if (name !== u.name || unit !== u.unit) acts.push(`Sửa thông tin ${name}`);
      if (body.unlock) acts.push(`Mở khoá đăng nhập ${u.name}`);
      await this.events.publish({ type: 'UserUpdated', userId: u.id, audit: acts.map((action): AuditEntry => ({ actor, type: 'Người dùng', action, ip })) }, t);
    });
    return { ok: true };
  }

  /** Command */
  async resetPassword(actor: CurrentUser, id: number, ip: string | null) {
    const u = await this.users.byId(id);
    if (!u) throw new HttpError(404, 'Không có người dùng này');
    const pw = tempPassword();
    await this.users.resetPassword(u.id, await hashPassword(pw));
    await this.sessions.deleteAll(u.id);
    await this.events.publish({ type: 'PasswordReset', userId: u.id, audit: { actor, type: 'Người dùng', action: `Đặt lại mật khẩu ${u.name}`, ip } }, this.db);
    return { tempPassword: pw };
  }

  /** Tài khoản quản trị đầu tiên lấy từ biến môi trường ADMIN_EMAIL, ADMIN_PASSWORD (đặt trên Vercel, không nằm trong mã).
   *  Lần đăng nhập đầu bắt buộc đổi mật khẩu. */
  async ensureAdmin() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD || '';
    if (!email || !pw) return;
    if (await this.users.hasAdmin()) return;
    await this.users.insertAdmin(email, process.env.ADMIN_NAME || 'Quản trị hệ thống', process.env.ADMIN_UNIT || 'P.KTCN', await hashPassword(pw));
  }
}
