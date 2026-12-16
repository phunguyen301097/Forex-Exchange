// Command của module tham số: cập nhật tham số hệ thống, ngưỡng cảnh báo và kênh nhận.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import type { SystemParams, Thresholds } from '../../../../shared/contracts/settings.js';
import type { SettingsRepository } from '../infrastructure/settings.repository.js';
import { applyParamsPatch, applyThresholdsPatch } from '../domain/policies.js';
import { diff } from '../domain/defaults.js';
import type { SettingsEvent } from '../domain/events.js';

/** Cổng sang module người dùng: danh sách tài khoản đang hoạt động (người nhận cảnh báo). */
export interface ActiveUsers { activeIds(): Promise<number[]> }

export class SettingsCommands {
  constructor(private readonly repo: SettingsRepository, private readonly events: EventPublisher<SettingsEvent>, private readonly users: ActiveUsers, private readonly db: Executor) {}

  /** body kiểm tra bằng schema zod ParamsPatch (domain/policies.ts): khoá không gửi thì giữ nguyên. */
  async updateParams(user: CurrentUser, body: unknown, ip: string | null): Promise<SystemParams> {
    const { params: cur } = await this.repo.load();
    const next = applyParamsPatch(cur, body);
    await this.repo.save('params', next, user.id);
    await this.events.publish({ type: 'ParamsUpdated', params: next, audit: { actor: user, type: 'Cấu hình', action: 'Cập nhật tham số hệ thống', detail: diff(cur, next), ip } }, this.db);
    return next;
  }

  async updateThresholds(user: CurrentUser, body: unknown, ip: string | null): Promise<Thresholds> {
    const { thr: cur } = await this.repo.load();
    const next = applyThresholdsPatch(cur, body, await this.users.activeIds());
    await this.repo.save('thr', next, user.id);
    await this.events.publish({ type: 'ThresholdsUpdated', thr: next, audit: { actor: user, type: 'Cấu hình', action: 'Cập nhật ngưỡng cảnh báo và kênh nhận', detail: diff(cur, next), ip } }, this.db);
    return next;
  }
}
