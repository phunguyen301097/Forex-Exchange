// Command của module nhật ký: ghi dòng nhật ký khi nghe sự kiện; xuất Excel và báo đã xuất file (bản thân cũng là sự kiện).
import type { Actor } from '../../../kernel/audit.js';
import type { Executor } from '../../../kernel/db/database.js';
import type { AnyEventSubscriber, EventPublisher } from '../../../kernel/events/event-bus.js';
import type { AuditFilter } from '../../../../shared/contracts/inputs.js';
import type { AuditEvent } from '../domain/events.js';
import type { AuditRepository } from '../infrastructure/audit.repository.js';

/** Nghe mọi sự kiện miền; sự kiện nào kèm audit thì ghi thành dòng nhật ký, trong cùng giao dịch với thao tác. */
export function listenForAudit(bus: AnyEventSubscriber, repo: AuditRepository) {
  bus.onAny(async (e, ex) => {
    if (!e.audit) return;
    for (const entry of Array.isArray(e.audit) ? e.audit : [e.audit]) await repo.insert(entry, ex);
  });
}

export class AuditCommands {
  constructor(private readonly repo: AuditRepository, private readonly events: EventPublisher<AuditEvent>, private readonly db: Executor) {}

  /** Xuất Excel: lấy dòng theo bộ lọc, ghi nhận việc xuất. raw: tham số truy vấn gốc, lưu kèm nhật ký như trước. */
  async export(f: AuditFilter, raw: Record<string, string>, actor: Actor, ip: string | null) {
    const rows = await this.repo.forExport(f);
    await this.events.publish({ type: 'AuditExported', rows: rows.length,
      audit: { actor, type: 'Xuất file', action: `Xuất Excel nhật ký thao tác (${rows.length} dòng)`, detail: raw, ip } }, this.db);
    return { rows };
  }

  /** Giao diện báo đã xuất file: chỉ ghi nhật ký. */
  async logExport(actor: Actor, what: string, ip: string | null) {
    await this.events.publish({ type: 'FileExported', what, audit: { actor, type: 'Xuất file', action: what, ip } }, this.db);
  }
}
