// Bộ nghe sự kiện của module tỷ giá: nến trong ngày (rate_tick) ghi theo sự kiện, không gọi thẳng từ use case.
import type { EventSubscriber } from '../../../kernel/events/event-bus.js';
import { tickChanged } from '../domain/rate.js';
import type { RateEvent } from '../domain/events.js';
import type { RateRepository } from '../infrastructure/rate.repository.js';
import type { AlertClosed } from '../../alerts/domain/events.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { RateCommands } from './rate-commands.js';

export function listenForTicks(bus: EventSubscriber<RateEvent>, repo: RateRepository) {
  // Bot đọc được số: chỉ ghi nến khi số đã lên bảng điện và khác lần trước, để nến luôn khớp bảng điện.
  bus.on('RateRecorded', async ({ key, quote, shown }, ex) => {
    if (shown && tickChanged(await repo.lastTickMid(key, ex), quote)) await repo.insertTick(key, quote, ex);
  });
  // Chuyên viên nhập tay: luôn ghi một nến.
  bus.on('RateManuallyEdited', async ({ key, quote }, ex) => { await repo.insertTick(key, quote, ex); });
}

/** Chuyên viên đóng cảnh báo thiếu số: ngày đó giữ số ngày gần nhất (QT06, victor duyệt 17/12). Bot hoặc chuyên viên thay khi có số. */
export function listenForHolds(bus: EventSubscriber<AlertClosed>, commands: RateCommands, markets: () => Promise<Market[]>) {
  bus.on('AlertClosed', async (e, ex) => {
    if (e.kind !== 'missing' && e.kind !== 'free_missing') return;
    const m = (await markets()).find(x => x.id === e.marketId);
    const actor = e.audit.actor;
    await commands.holdPrevious({ market_id: e.marketId, kind: e.kind === 'free_missing' ? 'free' : 'listed', d: e.d }, m?.name || e.marketId, 'chuyên viên đóng cảnh báo', actor, ex);
  });
}
