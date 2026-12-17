// SQL của bảng alert.
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { AlertKind, NewAlert } from '../domain/alert.js';

export class AlertRepository {
  constructor(private readonly db: Executor) {}
  async open(a: NewAlert, ex: Executor = this.db) {
    await ex.query(`insert into alert(market_id, kind, d, level, title, detail, action) values ($1,$2,$3,$4,$5,$6,$7) on conflict (market_id, kind, d) do nothing`,
      [a.market_id, a.kind, a.d, a.level, a.title, a.detail || null, a.action || null]);
  }
  async closeFor(marketId: string, kinds: AlertKind[], d: string, note: string, by: number | null, ex: Executor = this.db) {
    if (by == null) await ex.query(`update alert set open = false, closed_at = now(), closed_note = $4 where market_id = $1 and kind = any($2) and d = $3 and open`, [marketId, kinds, d, note]);
    else await ex.query(`update alert set open = false, closed_at = now(), closed_by = $4, closed_note = 'Đã nhập tay' where market_id = $1 and d = $2 and kind = any($3) and open`, [marketId, d, kinds, by]);
  }
  closeById(id: number, by: number, note: string) {
    return one<{ market_id: string; title: string; kind: string; d: string }>(this.db, `update alert set open = false, closed_at = now(), closed_by = $2, closed_note = $3 where id = $1 and open returning market_id, title, kind, d::text as d`, [id, by, note]);
  }
}
