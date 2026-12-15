// Cổng ghi nhật ký thao tác (QT08), dùng chung cho mọi module. Module audit cài đặt cổng này.
import type { Executor } from './db/database.js';

export type AuditType = 'Đăng nhập' | 'Sửa số liệu' | 'Kế hoạch' | 'Dự báo' | 'Cảnh báo' | 'Cấu hình' | 'Người dùng' | 'Dữ liệu' | 'Xuất file';
export interface Actor { id: number; name: string }
export interface AuditEntry { actor: Actor | null; type: AuditType; action: string; detail?: unknown; ip?: string | null }
export interface AuditTrail {
  /** ex: Executor của giao dịch đang mở, để nhật ký cùng thành công hoặc cùng huỷ với thao tác. */
  record(entry: AuditEntry, ex?: Executor): Promise<void>;
}
