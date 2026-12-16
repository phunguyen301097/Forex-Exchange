// Read model giám sát: vài con số tổng, gom một câu (phía đọc của CQRS, chỉ đọc).
import type { Database } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';

export class MonitoringReadModel {
  constructor(private readonly db: Database) {}
  get kind() { return this.db.kind; }
  /** Dung lượng CSDL (chỉ PostgreSQL thật có; PGlite trả null). */
  async dbBytes() { return this.db.kind === 'postgres' ? (await one<{ b: number }>(this.db, `select pg_database_size(current_database())::bigint as b`))!.b : null; }
  counts() {
    return one<{ rates: number; users: number; open_alerts: number; news: number }>(this.db, `select (select count(*) from rate)::int as rates, (select count(*) from app_user where active)::int as users, (select count(*) from alert where open)::int as open_alerts, (select count(*) from news_item)::int as news`);
  }
}
