// Sự kiện của module kế hoạch tỷ giá.
import type { AuditEntry } from '../../../kernel/audit.js';

/** Lưu một phiên bản mới (nháp hoặc ban hành ngay). */
export interface PlanVersionSaved { type: 'PlanVersionSaved'; id: number; marketId: string; year: number; v: number; draft: boolean; audit: AuditEntry }
/** Ban hành bản nháp. */
export interface PlanPublished { type: 'PlanPublished'; id: number; marketId: string; year: number; v: number; audit: AuditEntry }
export type PlanEvent = PlanVersionSaved | PlanPublished;
