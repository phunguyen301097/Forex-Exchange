// Sự kiện của module cảnh báo.
import type { AuditEntry } from '../../../kernel/audit.js';

export interface AlertClosed { type: 'AlertClosed'; id: number; marketId: string; audit: AuditEntry }
export type AlertEvent = AlertClosed;
