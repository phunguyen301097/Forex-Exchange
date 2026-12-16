// Sự kiện của module cảnh báo.
import type { AuditEntry } from '../../../kernel/audit.js';

/** Chuyên viên đóng tay một cảnh báo. kind, d: loại và ngày của cảnh báo (đóng cảnh báo thiếu số thì module tỷ giá giữ số ngày trước). */
export interface AlertClosed { type: 'AlertClosed'; id: number; marketId: string; kind: string; d: string; audit: AuditEntry }
export type AlertEvent = AlertClosed;
