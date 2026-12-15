// Module Kế hoạch tỷ giá (TN07): mỗi lần sửa là một phiên bản mới, có bản nháp và ban hành.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Database, Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import { HttpError, bad } from '../../kernel/http/errors.js';
import { route, type CurrentUser } from '../../kernel/http/router.js';
import { YMD } from '../../kernel/time.js';
import { parse, posNum } from '../../kernel/validation.js';
import { z } from 'zod';
import type { Market } from '../../../shared/contracts/catalog.js';

class PlanRepository {
  constructor(private readonly db: Executor) {}
  async nextVersion(t: Executor, marketId: string, year: number) {
    return ((await t.query<{ v: number | null }>(`select max(v) as v from plan_version where market_id = $1 and year = $2`, [marketId, year]))[0]?.v || 0) + 1;
  }
  async insert(t: Executor, p: { market_id: string; year: number; v: number; eff: string; vals: number[]; note: string; byName: string; userId: number | null; draft: boolean }) {
    return (await t.query<{ id: number; v: number }>(`insert into plan_version(market_id, year, v, eff, vals, note, by_name, user_id, draft) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, v`,
      [p.market_id, p.year, p.v, p.eff, p.vals, p.note, p.byName, p.userId, p.draft]))[0];
  }
  publish(id: number) { return one<{ v: number; market_id: string; year: number }>(this.db, `update plan_version set draft = false where id = $1 and draft returning v, market_id, year`, [id]); }
  async hasYear(marketId: string, year: number) { return !!(await one(this.db, `select 1 as x from plan_version where market_id = $1 and year = $2`, [marketId, year])); }
  async insertSample(marketId: string, year: number, vals: number[], byName: string, userId: number | null) {
    await this.db.query(`insert into plan_version(market_id, year, v, eff, vals, note, by_name, user_id) values ($1,$2,1,$3,$4,'Kế hoạch mẫu cho môi trường thử',$5,$6)`, [marketId, year, `${year}-01-01`, vals, byName, userId]);
  }
}

const Vals = z.unknown().transform((v, ctx) => {
  if (!Array.isArray(v) || v.length !== 12) { ctx.addIssue({ code: 'custom', message: 'Cần đủ 12 tháng' }); return z.NEVER; }
  return v.map((x, k) => parse(posNum('Tháng ' + (k + 1)), x));
});

export function createPlansModule(deps: { db: Database; audit: AuditTrail; market(id: unknown): Promise<Market | null> }) {
  const repo = new PlanRepository(deps.db);

  async function create(user: CurrentUser, body: any, ip: string | null) {
    const m = await deps.market(body?.market);
    if (!m) throw bad('Không có thị trường này');
    const year = Number(body.year);
    if (!Number.isInteger(year)) throw bad('Năm không hợp lệ');
    if (!YMD.test(body.eff || '') || Number(body.eff.slice(0, 4)) > year + 1) throw bad('Ngày hiệu lực không hợp lệ');
    const vals = parse(Vals, body.vals);
    const note = String(body.note || '').trim();
    if (note.length < 3) throw bad('Cần ghi lý do để lưu vết');
    const draft = !!body.draft;
    return deps.db.tx(async t => {
      const v = await repo.nextVersion(t, m.id, year);
      const r = await repo.insert(t, { market_id: m.id, year, v, eff: body.eff, vals, note, byName: user.name, userId: user.id, draft });
      await deps.audit.record({ actor: user, type: 'Kế hoạch', action: `${draft ? 'Lưu nháp' : 'Ban hành'} phiên bản v${v} tỷ giá kế hoạch ${m.name} năm ${year}`, detail: { eff: body.eff, vals, note }, ip }, t);
      return r;
    });
  }

  async function publish(user: CurrentUser, id: number, ip: string | null) {
    const p = await repo.publish(id);
    if (!p) throw new HttpError(404, 'Không có bản nháp này');
    const m = await deps.market(p.market_id);
    await deps.audit.record({ actor: user, type: 'Kế hoạch', action: `Ban hành phiên bản v${p.v} tỷ giá kế hoạch ${m!.name} năm ${p.year}`, ip });
    return { ok: true };
  }

  return {
    /** Cổng cho dữ liệu mẫu (module tỷ giá). */
    insertSampleIfMissing: async (marketId: string, year: number, vals: number[], user: { id: number; name: string } | null) => {
      if (await repo.hasYear(marketId, year)) return false;
      await repo.insertSample(marketId, year, vals, user?.name || 'Hệ thống', user?.id || null);
      return true;
    },
    routes: [
      route('POST', 'plans', 'plan', ({ user, body, ip }) => create(user, body, ip)),
      route('POST', 'plans/:id/publish', 'plan', ({ user, params, ip }) => publish(user, Number(params.id), ip)),
    ],
  };
}
