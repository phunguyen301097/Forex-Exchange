// SQL của bảng audit_log (chỉ ghi thêm, không sửa, không xoá).
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { AuditEntry } from '../../../kernel/audit.js';
import type { AuditFilter } from '../../../../shared/contracts/inputs.js';

export class AuditRepository {
  constructor(private readonly db: Executor) {}

  /** ex: Executor của bên phát sự kiện (giao dịch đang mở nếu có), để nhật ký cùng thành công hoặc cùng huỷ với thao tác. */
  async insert(e: AuditEntry, ex: Executor = this.db) {
    await ex.query(`insert into audit_log(user_id, user_name, type, action, detail, ip) values ($1, $2, $3, $4, $5::text::jsonb, $6)`,
      [e.actor?.id || null, e.actor?.name || 'Hệ thống', e.type, e.action, e.detail == null ? null : JSON.stringify(e.detail), e.ip ?? null]);
  }

  private where(f: AuditFilter) {
    const w: string[] = [], p: unknown[] = [];
    const add = (v: unknown, cond: (n: number) => string) => { p.push(v); w.push(cond(p.length)); };
    if (f.type) add(f.type, n => 'type = $' + n);
    if (f.user) add(f.user, n => 'user_name = $' + n);
    if (f.q) add('%' + f.q.toLowerCase() + '%', n => 'lower(action) like $' + n);
    if (f.from) add(f.from, n => 'at >= $' + n + '::date');
    if (f.to) add(f.to, n => 'at < $' + n + '::date + 1');
    return { where: w.length ? 'where ' + w.join(' and ') : '', p };
  }
  async count(f: AuditFilter) {
    const { where, p } = this.where(f);
    return (await one<{ n: number }>(this.db, 'select count(*)::int as n from audit_log ' + where, p))!.n;
  }
  async page(f: AuditFilter, size: number, page: number) {
    const { where, p } = this.where(f);
    return this.db.query('select id, at, user_name, type, action, detail, ip from audit_log ' + where + ' order by at desc, id desc limit ' + size + ' offset ' + (page - 1) * size, p);
  }
  async userNames() {
    return (await this.db.query<{ user_name: string }>('select distinct user_name from audit_log order by user_name')).map(r => r.user_name);
  }
  async forExport(f: AuditFilter) {
    const { where, p } = this.where(f);
    return this.db.query('select at, user_name, type, action, ip from audit_log ' + where + ' order by at desc limit 20000', p);
  }
}
