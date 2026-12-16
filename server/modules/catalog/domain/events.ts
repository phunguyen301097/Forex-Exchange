// Sự kiện của module danh mục (thị trường, lịch nghỉ).
import type { AuditEntry } from '../../../kernel/audit.js';

export interface HolidayAdded { type: 'HolidayAdded'; id: number; markets: string[]; audit: AuditEntry }
export interface HolidayRemoved { type: 'HolidayRemoved'; id: number; audit: AuditEntry }
export interface MarketCreated { type: 'MarketCreated'; id: string; audit: AuditEntry }
export interface MarketUpdated { type: 'MarketUpdated'; id: string; changed: string[]; audit: AuditEntry }
export interface MarketRemoved { type: 'MarketRemoved'; id: string; audit: AuditEntry }
export type CatalogEvent = HolidayAdded | HolidayRemoved | MarketCreated | MarketUpdated | MarketRemoved;

/** Nhãn ngày nghỉ: lặp hằng năm (MM-DD) hoặc một ngày cụ thể. */
export const holidayLabel = (md: string | null, d: string | null, dmy: (s: string) => string) => (md ? dmy(md) + ' hằng năm' : dmy(d!));
