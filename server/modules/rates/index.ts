// Module Tỷ giá: số theo ngày (rate), các lần đổi trong ngày (rate_tick), nạp lịch sử.
// Phát RateRecorded; tự nghe sự kiện của mình để ghi nến trong ngày. Module khác chỉ dùng giao diện công khai trả về ở đây.
import type { Database } from '../../kernel/db/database.js';
import type { EventPublisher, EventSubscriber } from '../../kernel/events/event-bus.js';
import type { RateEvent } from './domain/events.js';
import { RateRepository } from './infrastructure/rate.repository.js';
import { RateCommands } from './application/rate-commands.js';
import { RateQueries, type RateQueryDeps } from './application/rate-queries.js';
import { HistoryData, type SamplePlans } from './application/history-data.js';
import { listenForTicks } from './application/listeners.js';
import { rateRoutes } from './http/routes.js';

export type { RateEvent, RateRecorded, RateManuallyEdited } from './domain/events.js';
export type { Quote, RateKey } from './domain/rate.js';
export { windows, groupRates, deviation, MANUAL_CONFIRM_RATIO } from './domain/rate.js';
export type { ReadingSource, BotReading } from './application/rate-commands.js';
export type RatesModule = ReturnType<typeof createRatesModule>;

export function createRatesModule(deps: RateQueryDeps & { db: Database; events: EventPublisher<RateEvent> & EventSubscriber<RateEvent>; plans: SamplePlans }) {
  const repo = new RateRepository(deps.db);
  listenForTicks(deps.events, repo);
  const commands = new RateCommands(repo, deps.events, deps.db);
  const queries = new RateQueries(repo, deps);
  const history = new HistoryData(repo, deps.events, deps.db, { markets: deps.markets, settings: deps.settings, plans: deps.plans });
  return {
    commands,
    queries,
    purgeTicks: () => repo.purgeTicks(),
    routes: rateRoutes(queries, history),
  };
}
