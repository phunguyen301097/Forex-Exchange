// Command kế hoạch tỷ giá (TN07): lưu phiên bản mới (nháp hoặc ban hành), ban hành bản nháp, kế hoạch mẫu cho môi trường thử.
import type { Database, Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { Input, CreatePlanInput, ImportPlanInput } from '../../../../shared/contracts/inputs.js';
import type { PlanEvent } from '../domain/events.js';
import type { PlanRepository } from '../infrastructure/plan.repository.js';

type PlanItem = Omit<Input<typeof CreatePlanInput>, 'draft' | 'market'>;
const sameVals = (a: (number | string)[], b: number[]) => a.length === b.length && a.every((x, k) => Math.abs(Number(x) - b[k]) <= 1e-9 * Math.max(1, Math.abs(b[k])));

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
    return this.db.tx(t => this.save(t, user, m, input, input.draft, ip));
  }

  private async save(t: Executor, user: CurrentUser, m: Market, p: PlanItem, draft: boolean, ip: string | null, via = '') {
    const { year, eff, vals, buy, sell, base, name, note } = p;
    const v = await this.repo.nextVersion(t, m.id, year);
    const r = await this.repo.insert(t, { market_id: m.id, year, v, eff, vals, buy, sell, base, name, note, byName: user.name, userId: user.id, draft });
    await this.events.publish({ type: 'PlanVersionSaved', id: r.id, marketId: m.id, year, v, draft,
      audit: { actor: user, type: 'Kế hoạch', action: `${draft ? 'Lưu nháp' : 'Ban hành'} phiên bản v${v}${name ? ' "' + name + '"' : ''} tỷ giá kế hoạch ${m.name} năm ${year}${via}`, detail: { eff, vals, buy, sell, base, note }, ip } }, t);
    return r;
  }

  /** Tải file kế hoạch theo mẫu: mọi phiên bản có số trong một giao dịch. Phiên bản cùng tên, cùng số với bản đã lưu thì bỏ qua
   *  (tải lại cùng file không sinh phiên bản trùng); khác số thì thành phiên bản mới. */
  async importMany(user: CurrentUser, input: Input<typeof ImportPlanInput>, ip: string | null) {
    const ms = new Map<string, Market>();
    for (const it of input.items) {
      const m = await this.market(it.market);
      if (!m) throw bad(`Không có thị trường ${String(it.market)}`);
      ms.set(String(it.market), m);
    }
    return this.db.tx(async t => {
      let created = 0, skipped = 0;
      for (const it of input.items) {
        const m = ms.get(String(it.market)) as Market;
        const old = await this.repo.versions(t, m.id, it.year);
        if (old.some(o => (o.name || null) === it.name && sameVals(o.vals, it.vals))) { skipped++; continue; }
        await this.save(t, user, m, it, input.draft, ip, ' (tải file kế hoạch)');
        created++;
      }
      return { created, skipped };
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
