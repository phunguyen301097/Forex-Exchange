// Command của module tỷ giá: ghi số bot đọc được, ghi số nhập tay (gọi từ module nhập tay), nạp hàng loạt.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventBus } from '../../../kernel/events/event-bus.js';
import { localDate } from '../../../kernel/time.js';
import type { RateKind } from '../../../../shared/contracts/catalog.js';
import { botMayWrite, type Quote, type RateEvent, type RateKey } from '../domain/rate.js';
import type { BulkRow, RateRepository } from '../infrastructure/rate.repository.js';

export interface BotReading { buy: number; sell: number; srcDate?: string | null; srcTime?: string | null }
export interface ReadingSource { market_id: string; kind: RateKind; tz: string; name: string; market_name: string }

export class RateCommands {
  constructor(private readonly repo: RateRepository, private readonly events: EventBus<RateEvent>, private readonly db: Executor) {}

  /** Lưu số bot đọc được. Số nhập tay hoặc số lịch sử đã có thì giữ nguyên (người nhập quyết định).
   *  Phát RateRecorded để module cảnh báo đóng cảnh báo thiếu số và xét biến động lớn. */
  async recordBotReading(src: ReadingSource, r: BotReading): Promise<string> {
    const key: RateKey = { market_id: src.market_id, kind: src.kind, d: r.srcDate || localDate(src.tz) };
    const quote: Quote = { buy: r.buy, sell: r.sell, mid: (r.buy + r.sell) / 2 };
    if (botMayWrite(await this.repo.current(key))) await this.repo.upsertAuto(key, quote, src.name, r.srcTime || null);
    // Nến trong ngày: ghi mỗi khi số bot đổi. Lưu ý (chờ victor quyết): vẫn ghi cả khi dòng đang là số nhập tay.
    const last = await this.repo.lastTickMid(key);
    if (!last || Math.abs(last.mid - quote.mid) > 1e-12) await this.repo.insertTick(key, quote);
    const prev = await this.repo.previous(key);
    await this.events.publish({ type: 'RateRecorded', key, quote, marketName: src.market_name, sourceName: src.name, prev }, this.db);
    return key.d;
  }

  /** Ghi số nhập tay trong giao dịch của bên gọi: số nhập tay luôn thắng số bot. Trả về số cũ để lưu vết. */
  async writeManual(t: Executor, key: RateKey, quote: Quote, userId: number) {
    const old = await this.repo.current(key, t);
    await this.repo.upsertManual(t, key, quote, userId);
    await this.repo.insertTick(key, quote, t);
    return old ? { buy: old.buy, sell: old.sell, mid: old.mid } : null;
  }

  insertBulk(rows: BulkRow[], flag: 'history', source: string, userId: number | null, opts?: { overwriteHistory?: boolean }) {
    return this.repo.insertBulk(rows, flag, source, userId, opts);
  }
}
