// Bộ nghe sự kiện của module tỷ giá: nến trong ngày (rate_tick) ghi theo sự kiện, không gọi thẳng từ use case.
import type { EventSubscriber } from '../../../kernel/events/event-bus.js';
import { tickChanged } from '../domain/rate.js';
import type { RateEvent } from '../domain/events.js';
import type { RateRepository } from '../infrastructure/rate.repository.js';

export function listenForTicks(bus: EventSubscriber<RateEvent>, repo: RateRepository) {
  // Bot đọc được số: chỉ ghi nến khi số đã lên bảng điện và khác lần trước, để nến luôn khớp bảng điện.
  bus.on('RateRecorded', async ({ key, quote, shown }, ex) => {
    if (shown && tickChanged(await repo.lastTickMid(key, ex), quote)) await repo.insertTick(key, quote, ex);
  });
  // Chuyên viên nhập tay: luôn ghi một nến.
  bus.on('RateManuallyEdited', async ({ key, quote }, ex) => { await repo.insertTick(key, quote, ex); });
}
