// Sự kiện của module nhập tay. Việc nhập tay tỷ giá phát RateManuallyEdited (khai báo ở module tỷ giá, nơi nghe để ghi nến).
import type { AuditEntry } from '../../../kernel/audit.js';

export interface ParallelEntryRecorded { type: 'ParallelEntryRecorded'; marketId: string; d: string; audit: AuditEntry }
export type ManualEntryEvent = ParallelEntryRecorded;
