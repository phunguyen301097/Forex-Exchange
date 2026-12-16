// Command kế hoạch tỷ giá (TN07): lưu phiên bản mới (nháp hoặc ban hành), ban hành bản nháp, kế hoạch mẫu cho môi trường thử.
import type { Database } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { Input, CreatePlanInput } from '../../../../shared/contracts/inputs.js';
import type { PlanEvent } from '../domain/events.js';
import type { PlanRepository } from '../infrastructure/plan.repository.js';

export class PlanCommands {
  constructor(
    private readonly repo: PlanRepository,
    private readonly db: Database,
    private readonly events: EventPublisher<PlanEvent>,
    private readonly market: (id: unknown) => Promise<Market | null>,
  ) {}

  /** Phiên bản mới: số thứ tự, bản ghi và nhật ký trong một giao dịch. */
  async create(user: CurrentUser, input: Input<typeof CreatePlanInput>, ip: string | null) {
    const m = await this.market(input.market);
    if (!m) throw bad('Không có thị trường này');
    const { year, eff, vals, note, draft } = input;
    return this.db.tx(async t => {
      const v = await this.repo.nextVersion(t, m.id, year);
      const r = await this.repo.insert(t, { market_id: m.id, year, v, eff, vals, note, byName: user.name, userId: user.id, draft });
      await this.events.publish({ type: 'PlanVersionSaved', id: r.id, marketId: m.id, year, v, draft,
        audit: { actor: user, type: 'Kế hoạch', action: `${draft ? 'Lưu nháp' : 'Ban hành'} phiên bản v${v} tỷ giá kế hoạch ${m.name} năm ${year}`, detail: { eff, vals, note }, ip } }, t);
      return r;
    });
  }

  async publish(user: CurrentUser, id: number, ip: string | null) {
    const p = await this.repo.publish(id);
    if (!p) throw new HttpError(404, 'Không có bản nháp này');
    const m = await this.market(p.market_id);
    await this.events.publish({ type: 'PlanPublished', id, marketId: p.market_id, year: p.year, v: p.v,
      audit: { actor: user, type: 'Kế hoạch', action: `Ban hành phiên bản v${p.v} tỷ giá kế hoạch ${m!.name} năm ${p.year}`, ip } }, this.db);
    return { ok: true };
  }

  /** Kế hoạch mẫu v1 khi thị trường chưa có kế hoạch năm đó (dữ liệu mẫu của môi trường thử). */
  async insertSampleIfMissing(marketId: string, year: number, vals: number[], user: { id: number; name: string } | null) {
    if (await this.repo.hasYear(marketId, year)) return false;
    await this.repo.insertSample(marketId, year, vals, user?.name || 'Hệ thống', user?.id || null);
    return true;
  }
}
