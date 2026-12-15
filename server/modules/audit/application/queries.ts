import { YMD } from '../../../kernel/time.js';
import type { Actor, AuditTrail } from '../../../kernel/audit.js';
import type { AuditRepository } from '../infrastructure/audit.repository.js';

export interface AuditFilter { type?: string; user?: string; q?: string; from?: string; to?: string }
export const filterOf = (query: Record<string, string>): AuditFilter => ({
  type: query.type || undefined, user: query.user || undefined, q: query.q ? String(query.q) : undefined,
  from: YMD.test(query.from || '') ? query.from : undefined, to: YMD.test(query.to || '') ? query.to : undefined,
});

export class AuditQueries {
  constructor(private readonly repo: AuditRepository, private readonly trail: AuditTrail) {}

  async list(query: Record<string, string>) {
    const f = filterOf(query);
    const size = Math.min(200, Math.max(10, parseInt(query.size, 10) || 20)), page = Math.max(1, parseInt(query.page, 10) || 1);
    const total = await this.repo.count(f);
    const rows = await this.repo.page(f, size, page);
    const users = await this.repo.userNames();
    return { total, rows, users };
  }

  // Xuất Excel: chính việc xuất cũng được ghi nhật ký
  async export(query: Record<string, string>, actor: Actor, ip: string | null) {
    const rows = await this.repo.forExport(filterOf(query));
    await this.trail.record({ actor, type: 'Xuất file', action: `Xuất Excel nhật ký thao tác (${rows.length} dòng)`, detail: query, ip });
    return { rows };
  }

  /** Command: ghi nhận người dùng đã xuất file. */
  logExport(actor: Actor, what: string, ip: string | null) {
    return this.trail.record({ actor, type: 'Xuất file', action: what, ip });
  }
}
