// Cổng sang module khác mà module nhập tay cần (composition root nối cài đặt thật).
import type { Database, Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { HolidayRow, Market } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { Quote, RateEvent, RateKey } from '../../rates/index.js';
import type { ManualEntryEvent } from '../domain/events.js';

export interface ManualEntryDeps {
  db: Database;
  events: EventPublisher<RateEvent | ManualEntryEvent>;
  market(id: unknown): Promise<Market | null>;
  markets(): Promise<Market[]>;
  holidays(): Promise<HolidayRow[]>;
  settings(): Promise<Settings>;
  rates: {
    /** Ghi số nhập tay trong giao dịch t, trả số cũ. */
    writeManual(t: Executor, key: RateKey, quote: Quote, userId: number): Promise<Quote | null>;
    previous(market_id: string, kind: 'listed' | 'free', d: string): Promise<{ mid: number } | null>;
    autoListedSince(from: string): Promise<{ market_id: string; d: string; mid: number }[]>;
  };
  /** Số niêm yết bot đọc được theo ngày công bố của nguồn (module nguồn). */
  botListedSince(from: string): Promise<{ market_id: string; d: string; mid: number }[]>;
}
