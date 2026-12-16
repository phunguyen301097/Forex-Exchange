// Module Cảnh báo (TN09): thiếu số, biến động lớn. Mỗi thị trường, loại, ngày chỉ một cảnh báo.
// Không ai gọi thẳng module này: nó nghe sự kiện RateRecorded, RateManuallyEdited (tỷ giá) và RateMissing (bot) để mở, đóng cảnh báo;
// chuyên viên đóng tay qua API.
import type { Executor } from '../../kernel/db/database.js';
import type { EventPublisher, EventSubscriber } from '../../kernel/events/event-bus.js';
import type { Thresholds } from '../../../shared/contracts/settings.js';
import type { RateEvent } from '../rates/index.js';
import type { RateMissing } from '../sources/index.js';
import type { AlertEvent } from './domain/events.js';
import { AlertRepository } from './infrastructure/alert.repository.js';
import { AlertCommands } from './application/commands.js';
import { listenForAlerts } from './application/listeners.js';
import { alertRoutes } from './http/routes.js';

export type { AlertKind, NewAlert } from './domain/alert.js';
export type { AlertEvent } from './domain/events.js';

export function createAlertsModule(deps: {
  db: Executor;
  events: EventPublisher<AlertEvent> & EventSubscriber<RateEvent | RateMissing>;
  thresholds(ex: Executor): Promise<Thresholds>;
}) {
  const repo = new AlertRepository(deps.db);
  listenForAlerts(deps.events, repo, deps.thresholds);
  return { routes: alertRoutes(new AlertCommands(repo, deps.events, deps.db)) };
}
