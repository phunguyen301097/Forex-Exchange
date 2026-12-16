// Sự kiện của module lịch chạy.
import type { AuditEntry } from '../../../kernel/audit.js';

/** Quản trị bấm "Chạy ngay" (toàn bộ nguồn tỷ giá, một nguồn, hoặc bot tin tức). */
export interface BotRunRequested { type: 'BotRunRequested'; kind: 'rates' | 'news'; sourceId: string | null; audit: AuditEntry }
export type SchedulerEvent = BotRunRequested;
