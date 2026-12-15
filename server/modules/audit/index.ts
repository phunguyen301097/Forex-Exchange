// Module Nhật ký thao tác: ghi (cổng AuditTrail dùng chung, chỉ ghi thêm) và tra cứu, xuất Excel cho Quản trị.
import type { AuditEntry, AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { AuditRepository } from './infrastructure/audit.repository.js';
import { AuditQueries } from './application/queries.js';
import { auditRoutes } from './http/routes.js';

class AuditTrailService implements AuditTrail {
  constructor(private readonly repo: AuditRepository) {}
  record(entry: AuditEntry, ex?: Executor) { return this.repo.insert(entry, ex); }
}

export function createAuditModule(db: Executor) {
  const repo = new AuditRepository(db);
  const trail = new AuditTrailService(repo);
  return { trail, routes: auditRoutes(new AuditQueries(repo, trail)) };
}
