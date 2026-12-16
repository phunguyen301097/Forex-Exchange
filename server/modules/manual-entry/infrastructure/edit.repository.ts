// SQL của bảng rate_edit (vết sửa số) và parallel_entry (số nhập đối chiếu khi chạy song song).
import type { Executor } from '../../../kernel/db/database.js';
import type { Quote, RateKey } from '../../rates/index.js';

export class EditRepository {
  constructor(private readonly db: Executor) {}
  async insert(t: Executor, e: RateKey & Quote & { userId: number; userName: string; old: Quote | null; reason: string }) {
    await t.query(`insert into rate_edit(user_id, user_name, market_id, kind, d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [e.userId, e.userName, e.market_id, e.kind, e.d, e.old?.buy ?? null, e.old?.sell ?? null, e.old?.mid ?? null, e.buy, e.sell, e.mid, e.reason]);
  }
  list() { return this.db.query(`select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200`); }
  async upsertParallel(market_id: string, d: string, buy: number, sell: number, userId: number) {
    await this.db.query(`insert into parallel_entry(market_id, kind, d, buy, sell, mid, user_id) values ($1,'listed',$2,$3,$4,$5,$6)
    on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, user_id = excluded.user_id, at = now()`, [market_id, d, buy, sell, (buy + sell) / 2, userId]);
  }
  parallelSince(from: string) { return this.db.query<{ market_id: string; d: string; buy: number; sell: number; mid: number }>(`select market_id, d::text as d, buy, sell, mid from parallel_entry where kind = 'listed' and d >= $1`, [from]); }
}
