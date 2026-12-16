// Sự kiện của module dự báo.
import type { AuditEntry } from '../../../kernel/audit.js';

/** Chốt một phiên bản kế hoạch phần mềm dự báo (tay: có nhật ký; tự động đầu tháng: không). */
export interface ForecastLocked { type: 'ForecastLocked'; v: number; how: 'Chốt tay' | 'Tự động đầu tháng'; markets: number; audit?: AuditEntry }
export interface ForecastRunLogged { type: 'ForecastRunLogged'; ms: number; audit: AuditEntry }
export type ForecastEvent = ForecastLocked | ForecastRunLogged;
