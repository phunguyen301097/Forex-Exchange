// Bus sự kiện miền trong tiến trình. Module phát sự kiện (vd RateRecorded) mà không cần biết ai nghe;
// module khác đăng ký xử lý (ghi nến trong ngày, đóng cảnh báo, ghi nhật ký).
// Bộ xử lý chạy tuần tự theo thứ tự đăng ký và dùng chung Executor của giao dịch đang mở, nên cùng thành công hoặc cùng huỷ.
// Muốn tách module thành dịch vụ riêng: thay lớp này bằng outbox + hàng đợi, bên phát và bên nghe giữ nguyên.
import type { Executor } from '../db/database.js';

export interface DomainEvent { readonly type: string }
export type EventHandler<E extends DomainEvent> = (event: E, ex: Executor) => Promise<void>;

export class EventBus<E extends DomainEvent = DomainEvent> {
  private readonly handlers = new Map<string, EventHandler<any>[]>();
  on<T extends E['type']>(type: T, handler: EventHandler<Extract<E, { type: T }>>): this {
    this.handlers.set(type, [...(this.handlers.get(type) || []), handler]);
    return this;
  }
  async publish(event: E, ex: Executor): Promise<void> {
    for (const h of this.handlers.get(event.type) || []) await h(event, ex);
  }
}
