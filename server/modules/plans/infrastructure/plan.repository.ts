// SQL của bảng plan_version: mỗi lần sửa kế hoạch là một phiên bản mới, không sửa phiên bản cũ.
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';

export class PlanRepository {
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
