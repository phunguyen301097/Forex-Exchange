// Use case quản lý người dùng của Quản trị P.KTCN (TN15): thêm, sửa vai trò, khoá/mở, đặt lại mật khẩu.
import type { AuditTrail } from '../../../kernel/audit.js';
import type { Database } from '../../../kernel/db/database.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { ROLES, isRole, type Role } from '../../../../shared/contracts/auth.js';
import { EMAIL } from '../domain/user.js';
import { SessionRepository, UserRepository } from '../infrastructure/user.repository.js';
import { hashPassword, tempPassword } from '../infrastructure/crypto.js';

export class UserAdminService {
  constructor(private readonly db: Database, private readonly users: UserRepository, private readonly sessions: SessionRepository, private readonly audit: AuditTrail) {}

  /** Query */
  list() { return this.users.list(); }

  /** Command */
  async create(actor: CurrentUser, body: any, ip: string | null) {
    const email = String(body?.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) throw bad('Email không hợp lệ');
    const name = String(body.name || '').trim(), unit = String(body.unit || '').trim();
    if (!name) throw bad('Cần họ tên');
    if (!isRole(body.role)) throw bad('Vai trò không hợp lệ');
    if (await this.users.emailExists(email)) throw new HttpError(409, 'Email này đã có tài khoản');
    const pw = tempPassword();
    const r = await this.users.insert({ email, name, unit, role: body.role, pwHash: await hashPassword(pw) });
    await this.audit.record({ actor, type: 'Người dùng', action: `Thêm người dùng ${name} (${ROLES[body.role as Role]})`, detail: { email }, ip });
    return { id: r.id, tempPassword: pw };
  }

  /** Command: các thay đổi, việc huỷ phiên và nhật ký chạy trong một giao dịch. */
  async update(actor: CurrentUser, id: number, body: any, ip: string | null) {
    const u = await this.users.byId(id);
    if (!u) throw new HttpError(404, 'Không có người dùng này');
    const role: Role = body.role == null ? u.role : isRole(body.role) ? body.role : (() => { throw bad('Vai trò không hợp lệ'); })();
    const active = body.active == null ? u.active : !!body.active;
    if (u.role === 'admin' && (role !== 'admin' || !active) && (await this.users.countActiveAdmins(u.id)) === 0) throw bad('Cần giữ ít nhất một Quản trị đang hoạt động');
    const name = body.name == null ? u.name : String(body.name).trim() || u.name, unit = body.unit == null ? u.unit : String(body.unit).trim();
    await this.db.tx(async t => {
      await this.users.update(u.id, { role, active, name, unit, unlock: !!body.unlock }, t);
      if (!active || role !== u.role) await this.sessions.deleteAll(u.id, t);
      const acts: string[] = [];
      if (role !== u.role) acts.push(`Đổi vai trò ${u.name} thành ${ROLES[role]}`);
      if (active !== u.active) acts.push(`${active ? 'Mở' : 'Khoá'} tài khoản ${u.name}`);
      if (name !== u.name || unit !== u.unit) acts.push(`Sửa thông tin ${name}`);
      if (body.unlock) acts.push(`Mở khoá đăng nhập ${u.name}`);
      for (const a of acts) await this.audit.record({ actor, type: 'Người dùng', action: a, ip }, t);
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
    await this.audit.record({ actor, type: 'Người dùng', action: `Đặt lại mật khẩu ${u.name}`, ip });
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
