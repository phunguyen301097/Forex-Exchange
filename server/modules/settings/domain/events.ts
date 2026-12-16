// Sự kiện của module tham số.
import type { AuditEntry } from '../../../kernel/audit.js';
import type { SystemParams, Thresholds } from '../../../../shared/contracts/settings.js';

export interface ParamsUpdated { type: 'ParamsUpdated'; params: SystemParams; audit: AuditEntry }
export interface ThresholdsUpdated { type: 'ThresholdsUpdated'; thr: Thresholds; audit: AuditEntry }
export type SettingsEvent = ParamsUpdated | ThresholdsUpdated;
