// Module Tỷ giá: số theo ngày (rate), các lần đổi trong ngày (rate_tick), nạp lịch sử.
// Phát sự kiện RateRecorded; module khác chỉ dùng giao diện công khai trả về ở đây.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import type { EventBus } from '../../kernel/events/event-bus.js';
import { route } from '../../kernel/http/router.js';
import type { RateEvent } from './domain/rate.js';
import { RateRepository } from './infrastructure/rate.repository.js';
import { RateCommands } from './application/rate-commands.js';
import { RateQueries, type RateQueryDeps } from './application/rate-queries.js';
import { HistoryData, sampleAllowed, type SamplePlans } from './application/history-data.js';

export type { RateEvent, RateRecorded, RateManuallyEdited, Quote, RateKey } from './domain/rate.js';
export { windows, groupRates, deviation, MANUAL_CONFIRM_RATIO } from './domain/rate.js';
export type { ReadingSource, BotReading } from './application/rate-commands.js';
export type RatesModule = ReturnType<typeof createRatesModule>;

export function createRatesModule(deps: RateQueryDeps & { db: Executor; audit: AuditTrail; events: EventBus<RateEvent>; plans: SamplePlans }) {
  const repo = new RateRepository(deps.db);
  const commands = new RateCommands(repo, deps.events, deps.db);
  const queries = new RateQueries(repo, deps);
  const history = new HistoryData(repo, deps.audit, { markets: deps.markets, settings: deps.settings, plans: deps.plans });
  return {
    commands,
    queries,
    purgeTicks: () => repo.purgeTicks(),
    routes: [
      route('GET', 'rates/today', 'view', ({ waitUntil }) => queries.today(waitUntil)),
      route('GET', 'rates/history', 'view', () => queries.history()),
      route('GET', 'admin/history', 'audit', () => queries.coverage(sampleAllowed())),
      route('POST', 'admin/history/import', 'audit', ({ user, body, ip }) => history.import(user, body, ip)),
      route('POST', 'admin/history/sample', 'audit', ({ user, ip }) => history.loadSample(user, ip)),
    ],
  };
}
