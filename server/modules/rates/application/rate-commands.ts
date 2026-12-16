// Command của module tỷ giá: ghi số bot đọc được, ghi số nhập tay (gọi từ module nhập tay), nạp hàng loạt.
import type { Database, Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import { localDate } from '../../../kernel/time.js';
import type { RateKind } from '../../../../shared/contracts/catalog.js';
import { botMayWrite, type Quote, type RateKey } from '../domain/rate.js';
import type { RateEvent } from '../domain/events.js';
import type { BulkRow, RateRepository } from '../infrastructure/rate.repository.js';

export interface BotReading { buy: number; sell: number; srcDate?: string | null; srcTime?: string | null }
export interface ReadingSource { market_id: string; kind: RateKind; tz: string; name: string; market_name: string }

export class RateCommands {
  constructor(private readonly repo: RateRepository, private readonly events: EventPublisher<RateEvent>, private readonly db: Database) {}

  /** Lưu số bot đọc được. Số nhập tay hoặc số lịch sử đã có thì giữ nguyên (người nhập quyết định).
   *  Một giao dịch: ghi số, rồi phát RateRecorded để bên nghe (nến trong ngày, cảnh báo) chạy cùng giao dịch,
   *  nên lỗi giữa chừng thì huỷ cả, không có cảnh huống số đã lưu mà cảnh báo chưa cập nhật. */
  recordBotReading(src: ReadingSource, r: BotReading): Promise<string> {
    const key: RateKey = { market_id: src.market_id, kind: src.kind, d: r.srcDate || localDate(src.tz) };
    const quote: Quote = { buy: r.buy, sell: r.sell, mid: (r.buy + r.sell) / 2 };
    return this.db.tx(async t => {
      if (botMayWrite(await this.repo.current(key, t))) await this.repo.upsertAuto(key, quote, src.name, r.srcTime || null, t);
      const prev = await this.repo.previous(key, t);
      await this.events.publish({ type: 'RateRecorded', key, quote, marketName: src.market_name, sourceName: src.name, prev }, t);
      return key.d;
    });
  }

  /** Ghi số nhập tay trong giao dịch của bên gọi: số nhập tay luôn thắng số bot. Trả về số cũ để lưu vết.
   *  Bên gọi phát RateManuallyEdited trong cùng giao dịch (nến trong ngày, đóng cảnh báo, nhật ký nghe sự kiện này). */
  async writeManual(t: Executor, key: RateKey, quote: Quote, userId: number) {
    const old = await this.repo.current(key, t);
    await this.repo.upsertManual(t, key, quote, userId);
    return old ? { buy: old.buy, sell: old.sell, mid: old.mid } : null;
  }

  insertBulk(rows: BulkRow[], flag: 'history', source: string, userId: number | null, opts?: { overwriteHistory?: boolean }) {
    return this.repo.insertBulk(rows, flag, source, userId, opts);
  }
}
