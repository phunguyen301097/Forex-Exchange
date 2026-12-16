// Bộ nghe sự kiện của module cảnh báo: mở, đóng cảnh báo theo sự kiện của module tỷ giá, nhập tay và bot.
// Chạy trong giao dịch của bên phát (ex), nên đọc ngưỡng cũng qua ex.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventSubscriber } from '../../../kernel/events/event-bus.js';
import type { Thresholds } from '../../../../shared/contracts/settings.js';
import type { RateEvent } from '../../rates/index.js';
import type { RateMissing } from '../../sources/index.js';
import { jumpAlert, missingKind } from '../domain/alert.js';
import type { AlertRepository } from '../infrastructure/alert.repository.js';

export function listenForAlerts(bus: EventSubscriber<RateEvent | RateMissing>, repo: AlertRepository, thresholds: (ex: Executor) => Promise<Thresholds>) {
  // Bot đã lấy được số: đóng cảnh báo thiếu số; số lên bảng điện mà biến động lớn so với ngày có số liền trước thì mở cảnh báo.
  bus.on('RateRecorded', async (e, ex) => {
    await repo.closeFor(e.key.market_id, ['missing', 'free_missing'], e.key.d, 'Bot đã lấy được số', null, ex);
    if (!e.shown || !e.prev || !(e.prev.mid > 0)) return;
    const a = jumpAlert(e, (await thresholds(ex)).day);
    if (a) await repo.open(a, ex);
  });
  // Chuyên viên nhập tay: đóng cảnh báo thiếu số cùng giao dịch.
  bus.on('RateManuallyEdited', async (e, ex) => {
    await repo.closeFor(e.key.market_id, [missingKind(e.key.kind)], e.key.d, 'Đã nhập tay', e.userId, ex);
  });
  // Ngày thiếu số đã giữ số ngày trước (đóng cảnh báo hoặc quá hạn nhập bù): đóng cảnh báo thiếu số còn mở.
  bus.on('RateHeld', async (e, ex) => {
    await repo.closeFor(e.key.market_id, [missingKind(e.key.kind)], e.key.d, 'Giữ số ngày trước: ' + e.reason, null, ex);
  });
  // Bot hết lượt thử, hoặc nguồn nhập tay đến giờ nhắc mà chưa có số: mở cảnh báo thiếu số.
  bus.on('RateMissing', async (e, ex) => {
    await repo.open({ market_id: e.market_id, kind: missingKind(e.kind), d: e.d, level: e.level, title: e.title, detail: e.detail, action: e.action }, ex);
  });
}
