// Module Danh mục: thị trường (bảng master, Quản trị thêm sửa xoá), nguồn mặc định, ngày nghỉ; read model danh mục gộp một câu cho bảng điện.
import type { Executor } from '../../kernel/db/database.js';
import type { EventPublisher } from '../../kernel/events/event-bus.js';
import { CatalogRepository } from './infrastructure/catalog.repository.js';
import { HolidayCommands } from './application/commands.js';
import { catalogRoutes } from './http/routes.js';
import { MarketCommands } from './application/market-commands.js';
import type { CatalogEvent } from './domain/events.js';

export type { CatalogSnapshot } from './infrastructure/catalog.repository.js';
export type { CatalogEvent } from './domain/events.js';
export type CatalogModule = ReturnType<typeof createCatalogModule>;

export function createCatalogModule(deps: { db: Executor; events: EventPublisher<CatalogEvent> }) {
  const repo = new CatalogRepository(deps.db);
  return {
    /** Giao diện công khai cho module khác (chỉ đọc). */
    snapshot: () => repo.snapshot(),
    holidays: () => repo.holidays(),
    markets: () => repo.markets(),
    market: async (id: unknown) => { const m = await repo.market(id); return m && m.active !== false ? m : null; },
    marketIds: () => repo.marketIds(),
    seed: (t: Executor) => repo.seed(t),
    routes: catalogRoutes(new HolidayCommands(repo, deps.events, deps.db), new MarketCommands(repo, deps.events, deps.db)),
  };
}
