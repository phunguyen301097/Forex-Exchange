// Sự kiện của module nguồn và bot.
import type { AuditEntry } from '../../../kernel/audit.js';
import type { RateKind } from '../../../../shared/contracts/catalog.js';

/** Chưa có số của một thị trường trong ngày (bot hết lượt thử, hoặc nguồn nhập tay đến giờ nhắc). Module cảnh báo nghe để mở cảnh báo. */
export interface RateMissing {
  type: 'RateMissing'; market_id: string; kind: RateKind; d: string; level: 'warning' | 'error'; title: string; detail: string; action: string;
}
export interface SourceUpdated { type: 'SourceUpdated'; id: string; changed: string[]; audit: AuditEntry }
export type SourceEvent = RateMissing | SourceUpdated;
