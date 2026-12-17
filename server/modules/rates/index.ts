// Module Tỷ giá: số theo ngày (rate), các lần đổi trong ngày (rate_tick), nạp lịch sử.
// Phát RateRecorded; tự nghe sự kiện của mình để ghi nến trong ngày. Module khác chỉ dùng giao diện công khai trả về ở đây.
import type { Database } from '../../kernel/db/database.js';
import type { EventPublisher, EventSubscriber } from '../../kernel/events/event-bus.js';
import type { RateEvent } from './domain/events.js';
import { RateRepository } from './infrastructure/rate.repository.js';
import { RateCommands } from './application/rate-commands.js';
import { RateQueries, type RateQueryDeps } from './application/rate-queries.js';
import { HistoryData, type SamplePlans } from './application/history-data.js';
import { DataAdmin } from './application/data-admin.js';
import { DataAdminRepository } from './infrastructure/data-admin.repository.js';
import { listenForHolds, listenForTicks } from './application/listeners.js';
import type { AlertClosed } from '../alerts/domain/events.js';
import { rateRoutes } from './http/routes.js';

export type { RateEvent, RateRecorded, RateManuallyEdited, RateHeld, RatesBulkChanged } from './domain/events.js';
export type { Quote, RateKey } from './domain/rate.js';
export { windows, groupRates, deviation, MANUAL_CONFIRM_RATIO } from './domain/rate.js';
export type { ReadingSource, BotReading } from './application/rate-commands.js';
export type RatesModule = ReturnType<typeof createRatesModule>;

export function createRatesModule(deps: RateQueryDeps & { db: Database; events: EventPublisher<RateEvent> & EventSubscriber<RateEvent | AlertClosed>; plans: SamplePlans }) {
  const repo = new RateRepository(deps.db);
  listenForTicks(deps.events as unknown as EventSubscriber<RateEvent>, repo);
  const commands = new RateCommands(repo, deps.events, deps.db);
  listenForHolds(deps.events as unknown as EventSubscriber<AlertClosed>, commands, deps.markets);
  const queries = new RateQueries(repo, deps);
  const history = new HistoryData(repo, deps.events, deps.db, { markets: deps.markets, settings: deps.settings, plans: deps.plans });
  const dataRepo = new DataAdminRepository(deps.db);
  const data = new DataAdmin(dataRepo, repo, deps.events, deps.db, { markets: deps.markets, settings: deps.settings });
  return {
    commands,
    queries,
    purgeTicks: () => repo.purgeTicks(),
    /** Xoá hẳn dòng nằm thùng rác quá params.trashDays ngày. */
    purgeTrash: (days: number) => dataRepo.purgeTrash(days),
    routes: rateRoutes(queries, history, data),
  };
}
