// Sự kiện miền của module tỷ giá.
import type { AuditEntry } from '../../../kernel/audit.js';
import type { Quote, RateKey } from './rate.js';

/** Bot vừa đọc được số của một nguồn. shown: số đã lên bảng điện (false: dòng số lịch sử, hoặc số nhập tay chưa có số mới).
 *  Nghe: nến trong ngày (rates), cảnh báo (alerts); có audit khi bot thay số nhập tay. */
export interface RateRecorded {
  type: 'RateRecorded';
  key: RateKey;
  quote: Quote;
  marketName: string;
  sourceName: string;
  prev: { mid: number; d: string } | null;
  shown: boolean;
  audit?: AuditEntry;
}
/** Chuyên viên vừa nhập tay hoặc sửa số (module nhập tay phát). Nghe: nến trong ngày, cảnh báo, nhật ký. */
export interface RateManuallyEdited {
  type: 'RateManuallyEdited';
  key: RateKey;
  quote: Quote;
  old: Quote | null;
  userId: number;
  audit: AuditEntry;
}
/** Ngày thiếu số được giữ số ngày gần nhất (đóng cảnh báo hoặc quá hạn nhập bù). Nghe: cảnh báo (đóng cảnh báo thiếu số), nhật ký. */
export interface RateHeld {
  type: 'RateHeld';
  key: RateKey;
  quote: Quote;
  fromD: string;
  /** Lý do để ghi vào cảnh báo: đóng cảnh báo hay quá hạn nhập bù. */
  reason: string;
  audit: AuditEntry;
}
/** Nạp dữ liệu lịch sử từ file. */
export interface HistoryImported { type: 'HistoryImported'; rows: number; ok: number; audit: AuditEntry }
/** Nạp dữ liệu mẫu cho môi trường thử. */
export interface SampleLoaded { type: 'SampleLoaded'; rates: number; plans: number; audit: AuditEntry }
/** Quản trị sửa dữ liệu hàng loạt (xoá vào thùng rác, khôi phục, nhân hệ số, hoàn tác lần nạp). Nghe: nhật ký. */
export interface RatesBulkChanged { type: 'RatesBulkChanged'; action: 'delete' | 'restore' | 'scale' | 'undo'; count: number; audit: AuditEntry }
export type RateEvent = RateRecorded | RateManuallyEdited | RateHeld | HistoryImported | SampleLoaded | RatesBulkChanged;
