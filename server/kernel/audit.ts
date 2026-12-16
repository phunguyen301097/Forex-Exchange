// Dòng nhật ký thao tác (QT08), dùng chung cho mọi module. Module không ghi nhật ký trực tiếp:
// mỗi thao tác phát một sự kiện miền kèm trường audit, module audit nghe mọi sự kiện và ghi (xem kernel/events/event-bus.ts).
export type AuditType = 'Đăng nhập' | 'Sửa số liệu' | 'Kế hoạch' | 'Dự báo' | 'Cảnh báo' | 'Cấu hình' | 'Người dùng' | 'Dữ liệu' | 'Xuất file';
export interface Actor { id: number; name: string }
export interface AuditEntry { actor: Actor | null; type: AuditType; action: string; detail?: unknown; ip?: string | null }
