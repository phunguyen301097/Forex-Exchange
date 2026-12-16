// Sự kiện của module nhật ký: chính việc xuất file cũng được ghi nhật ký.
import type { AuditEntry } from '../../../kernel/audit.js';

/** Quản trị xuất Excel nhật ký thao tác. */
export interface AuditExported { type: 'AuditExported'; rows: number; audit: AuditEntry }
/** Người dùng xuất file trên giao diện (Excel, ảnh biểu đồ…). */
export interface FileExported { type: 'FileExported'; what: string; audit: AuditEntry }
export type AuditEvent = AuditExported | FileExported;
