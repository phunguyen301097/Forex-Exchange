import type { AuditTrail } from '../../../kernel/audit.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import type { Settings, SystemParams, Thresholds } from '../../../../shared/contracts/settings.js';
import type { SettingsRepository } from '../infrastructure/settings.repository.js';
import { applyParamsPatch, applyThresholdsPatch } from '../domain/policies.js';
import { diff } from '../domain/defaults.js';

/** Cổng sang module người dùng: danh sách tài khoản đang hoạt động (người nhận cảnh báo). */
export interface ActiveUsers { activeIds(): Promise<number[]> }

export class SettingsService {
  constructor(private readonly repo: SettingsRepository, private readonly audit: AuditTrail, private readonly users: ActiveUsers) {}

  /** Query: tham số và ngưỡng hiện hành (đã gộp mặc định). */
  get(): Promise<Settings> { return this.repo.load(); }

  /** Command: cập nhật tham số hệ thống. */
  async updateParams(user: CurrentUser, body: unknown, ip: string | null): Promise<SystemParams> {
    const { params: cur } = await this.repo.load();
    const next = applyParamsPatch(cur, body);
    await this.repo.save('params', next, user.id);
    await this.audit.record({ actor: user, type: 'Cấu hình', action: 'Cập nhật tham số hệ thống', detail: diff(cur, next), ip });
    return next;
  }

  /** Command: cập nhật ngưỡng cảnh báo và kênh nhận. */
  async updateThresholds(user: CurrentUser, body: unknown, ip: string | null): Promise<Thresholds> {
    const { thr: cur } = await this.repo.load();
    const next = applyThresholdsPatch(cur, body, await this.users.activeIds());
    await this.repo.save('thr', next, user.id);
    await this.audit.record({ actor: user, type: 'Cấu hình', action: 'Cập nhật ngưỡng cảnh báo và kênh nhận', detail: diff(cur, next), ip });
    return next;
  }
}
