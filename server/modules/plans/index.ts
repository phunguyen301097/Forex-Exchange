// Module Kế hoạch tỷ giá (TN07): mỗi lần sửa là một phiên bản mới, có bản nháp và ban hành.
// Phía đọc (danh sách phiên bản) nằm trong read model bootstrap của module workspace.
import type { Database } from '../../kernel/db/database.js';
import type { EventPublisher } from '../../kernel/events/event-bus.js';
import type { Market } from '../../../shared/contracts/catalog.js';
import { PlanRepository } from './infrastructure/plan.repository.js';
import { PlanCommands } from './application/commands.js';
import { planRoutes } from './http/routes.js';
import type { PlanEvent } from './domain/events.js';

export type { PlanEvent } from './domain/events.js';

export function createPlansModule(deps: { db: Database; events: EventPublisher<PlanEvent>; market(id: unknown): Promise<Market | null> }) {
  const c = new PlanCommands(new PlanRepository(deps.db), deps.db, deps.events, deps.market);
  return {
    /** Cổng cho dữ liệu mẫu (module tỷ giá). */
    insertSampleIfMissing: c.insertSampleIfMissing.bind(c),
    routes: planRoutes(c),
  };
}
