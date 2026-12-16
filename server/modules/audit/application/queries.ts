// Query của module nhật ký: tra cứu có lọc, phân trang.
import type { AuditFilter } from '../../../../shared/contracts/inputs.js';
import type { AuditRepository } from '../infrastructure/audit.repository.js';

export class AuditQueries {
  constructor(private readonly repo: AuditRepository) {}

  async list(f: AuditFilter, size: number, page: number) {
    const total = await this.repo.count(f);
    const rows = await this.repo.page(f, size, page);
    const users = await this.repo.userNames();
    return { total, rows, users };
  }
}
