// Command của module cảnh báo: chuyên viên đóng tay một cảnh báo.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError } from '../../../kernel/http/errors.js';
import type { AlertEvent } from '../domain/events.js';
import type { AlertRepository } from '../infrastructure/alert.repository.js';

export class AlertCommands {
  constructor(private readonly repo: AlertRepository, private readonly events: EventPublisher<AlertEvent>, private readonly db: Executor) {}

  async close(user: CurrentUser, id: number, note: string, ip: string | null) {
    const a = await this.repo.closeById(id, user.id, note);
    if (!a) throw new HttpError(404, 'Cảnh báo không còn mở');
    await this.events.publish({ type: 'AlertClosed', id, marketId: a.market_id, kind: a.kind, d: a.d, audit: { actor: user, type: 'Cảnh báo', action: `Đóng cảnh báo: ${a.title}`, ip } }, this.db);
    return { ok: true };
  }
}
