// Command lịch nghỉ (QT02): thêm, xoá ngày nghỉ theo thị trường.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { dmyOf } from '../../../kernel/time.js';
import type { Input, AddHolidayInput } from '../../../../shared/contracts/inputs.js';
import type { CatalogRepository } from '../infrastructure/catalog.repository.js';
import { holidayLabel, type CatalogEvent } from '../domain/events.js';

export class HolidayCommands {
  constructor(private readonly repo: CatalogRepository, private readonly events: EventPublisher<CatalogEvent>, private readonly db: Executor) {}

  async add(user: CurrentUser, input: Input<typeof AddHolidayInput>, ip: string | null) {
    const ids = await this.repo.marketIds();
    const markets = input.markets.filter(x => ids.includes(x));
    if (!markets.length) throw bad('Chọn ít nhất một thị trường');
    const { md, d, note } = input;
    const r = await this.repo.addHoliday(md, d, markets, note);
    await this.events.publish({ type: 'HolidayAdded', id: r.id, markets,
      audit: { actor: user, type: 'Cấu hình', action: `Thêm ngày nghỉ ${holidayLabel(md, d, dmyOf)}: ${note}`, detail: { markets }, ip } }, this.db);
    return r;
  }

  async remove(user: CurrentUser, id: number, ip: string | null) {
    const h = await this.repo.deleteHoliday(id);
    if (!h) throw new HttpError(404, 'Không có ngày nghỉ này');
    await this.events.publish({ type: 'HolidayRemoved', id,
      audit: { actor: user, type: 'Cấu hình', action: `Xoá ngày nghỉ ${holidayLabel(h.md, h.d, dmyOf)}: ${h.note}`, ip } }, this.db);
    return { ok: true };
  }
}
