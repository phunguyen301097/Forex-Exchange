// Bus sự kiện miền trong tiến trình. Module phát sự kiện (vd RateRecorded) mà không cần biết ai nghe;
// module khác đăng ký xử lý: ghi nến trong ngày, mở/đóng cảnh báo, ghi nhật ký thao tác.
// Bộ xử lý chạy tuần tự theo thứ tự đăng ký và dùng chung Executor của bên phát (giao dịch đang mở, nếu có),
// nên thao tác và mọi việc nghe theo cùng thành công hoặc cùng huỷ.
// Muốn tách module thành dịch vụ riêng: thay lớp này bằng outbox + hàng đợi, bên phát và bên nghe giữ nguyên.
import type { Executor } from '../db/database.js';
import type { AuditEntry } from '../audit.js';

/** Mọi sự kiện miền có type; audit (nếu có) là dòng nhật ký thao tác mà module nhật ký sẽ ghi khi nghe sự kiện. */
export interface DomainEvent {
  readonly type: string;
  readonly audit?: AuditEntry | readonly AuditEntry[];
}
export type EventHandler<E extends DomainEvent> = (event: E, ex: Executor) => Promise<void>;

/** Cổng phát sự kiện: module chỉ cần cổng này để phát. */
export interface EventPublisher<E extends DomainEvent> {
  publish(event: E, ex: Executor): Promise<void>;
}
/** Cổng đăng ký nghe sự kiện theo tên. */
export interface EventSubscriber<E extends DomainEvent> {
  on<T extends E['type']>(type: T, handler: EventHandler<Extract<E, { type: T }>>): unknown;
}
/** Nghe mọi sự kiện (module nhật ký). */
export interface AnyEventSubscriber {
  onAny(handler: EventHandler<DomainEvent>): unknown;
}

export class EventBus<E extends DomainEvent = DomainEvent> implements EventPublisher<E>, EventSubscriber<E>, AnyEventSubscriber {
  private readonly handlers = new Map<string, EventHandler<any>[]>();
  private readonly any: EventHandler<DomainEvent>[] = [];
  on<T extends E['type']>(type: T, handler: EventHandler<Extract<E, { type: T }>>): this {
    this.handlers.set(type, [...(this.handlers.get(type) || []), handler]);
    return this;
  }
  onAny(handler: EventHandler<DomainEvent>): this {
    this.any.push(handler);
    return this;
  }
  async publish(event: E, ex: Executor): Promise<void> {
    for (const h of this.handlers.get(event.type) || []) await h(event, ex);
    for (const h of this.any) await h(event, ex);
  }
}
