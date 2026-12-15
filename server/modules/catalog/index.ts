// Module Danh mục: thị trường, ngày nghỉ, và read model danh mục gộp một câu cho bảng điện.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { route } from '../../kernel/http/router.js';
import { CatalogRepository } from './infrastructure/catalog.repository.js';
import { HolidayService } from './application/holiday.service.js';

export type { CatalogSnapshot } from './infrastructure/catalog.repository.js';
export type CatalogModule = ReturnType<typeof createCatalogModule>;

export function createCatalogModule(deps: { db: Executor; audit: AuditTrail }) {
  const repo = new CatalogRepository(deps.db);
  const holidays = new HolidayService(repo, deps.audit);
  return {
    /** Giao diện công khai cho module khác (chỉ đọc). */
    snapshot: () => repo.snapshot(),
    holidays: () => repo.holidays(),
    markets: () => repo.markets(),
    market: (id: unknown) => repo.market(id),
    marketIds: () => repo.marketIds(),
    seed: (t: Executor) => repo.seed(t),
    routes: [
      route('POST', 'admin/holidays', 'config', ({ user, body, ip }) => holidays.add(user, body, ip)),
      route('DELETE', 'admin/holidays/:id', 'config', ({ user, params, ip }) => holidays.remove(user, Number(params.id), ip)),
    ],
  };
}
