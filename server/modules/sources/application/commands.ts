// Command cấu hình nguồn (QT01): tên, mức tự động, quy tắc, giờ chạy, thử lại, bật/tắt.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError } from '../../../kernel/http/errors.js';
import type { Input, UpdateSourceInput } from '../../../../shared/contracts/inputs.js';
import { mergeSourcePatch } from '../domain/schedule.js';
import type { SourceEvent } from '../domain/events.js';
import type { SourceRepository } from '../infrastructure/source.repository.js';

export class SourceCommands {
  constructor(private readonly repo: SourceRepository, private readonly events: EventPublisher<SourceEvent>, private readonly db: Executor) {}

  async update(user: CurrentUser, id: string, patch: Input<typeof UpdateSourceInput>, ip: string | null) {
    const s = await this.repo.byId(id);
    if (!s) throw new HttpError(404, 'Không có nguồn này');
    const v = mergeSourcePatch(s as any, patch);
    await this.repo.update(s.id, v);
    const changed = (Object.keys(v) as (keyof typeof v)[]).filter(k => JSON.stringify(v[k] ?? null) !== JSON.stringify((s as any)[k] ?? null));
    await this.events.publish({ type: 'SourceUpdated', id: s.id, changed, audit: { actor: user, type: 'Cấu hình',
      action: changed.length === 1 && changed[0] === 'enabled' ? `${v.enabled ? 'Bật' : 'Tắt'} nguồn ${s.name} (${s.market_id})` : `Sửa cấu hình nguồn ${s.name} (${s.market_id}): ${changed.join(', ') || 'không đổi'}`,
      detail: Object.fromEntries(changed.map(k => [k, { old: s[k], new: v[k] }])), ip } }, this.db);
    return { ok: true };
  }
}
