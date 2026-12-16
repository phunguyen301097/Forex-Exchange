// Module Nhật ký thao tác (QT08): nghe mọi sự kiện miền và ghi dòng nhật ký kèm theo; tra cứu, xuất Excel cho Quản trị.
// Module khác không gọi module này: chúng chỉ phát sự kiện có trường audit.
import type { Executor } from '../../kernel/db/database.js';
import type { AnyEventSubscriber, EventPublisher } from '../../kernel/events/event-bus.js';
import { AuditRepository } from './infrastructure/audit.repository.js';
import { AuditQueries } from './application/queries.js';
import { AuditCommands, listenForAudit } from './application/commands.js';
import { auditRoutes } from './http/routes.js';
import type { AuditEvent } from './domain/events.js';

export type { AuditEvent } from './domain/events.js';

export function createAuditModule(deps: { db: Executor; events: EventPublisher<AuditEvent> & AnyEventSubscriber }) {
  const repo = new AuditRepository(deps.db);
  listenForAudit(deps.events, repo);
  return { routes: auditRoutes(new AuditQueries(repo), new AuditCommands(repo, deps.events, deps.db)) };
}
