// Sự kiện của module danh mục (lịch nghỉ).
import type { AuditEntry } from '../../../kernel/audit.js';

export interface HolidayAdded { type: 'HolidayAdded'; id: number; markets: string[]; audit: AuditEntry }
export interface HolidayRemoved { type: 'HolidayRemoved'; id: number; audit: AuditEntry }
export type CatalogEvent = HolidayAdded | HolidayRemoved;

/** Nhãn ngày nghỉ: lặp hằng năm (MM-DD) hoặc một ngày cụ thể. */
export const holidayLabel = (md: string | null, d: string | null, dmy: (s: string) => string) => (md ? dmy(md) + ' hằng năm' : dmy(d!));
