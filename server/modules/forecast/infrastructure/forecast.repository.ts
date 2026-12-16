// SQL của bảng forecast_version (phiên bản chốt) và forecast_run (lượt chạy dự báo).
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { ForecastVals } from '../domain/series.js';

export class ForecastRepository {
  constructor(private readonly db: Executor) {}
  async nextVersion() { return ((await one<{ v: number | null }>(this.db, `select max(v) as v from forecast_version`))?.v || 0) + 1; }
  async insertVersion(v: number, at: string, byName: string, how: string, vals: ForecastVals) {
    await this.db.query(`insert into forecast_version(v, at, by_name, how, vals) values ($1, $2, $3, $4, $5::text::jsonb)`, [v, at, byName, how, JSON.stringify(vals)]);
  }
  async hasVersionSince(d: string) { return !!(await one(this.db, `select 1 as x from forecast_version where at >= $1 limit 1`, [d])); }
  async logRun(userName: string, ms: number, scope: string, horizon: string) {
    await this.db.query(`insert into forecast_run(user_name, ms, scope, horizon) values ($1,$2,$3,$4)`, [userName, ms, scope, horizon]);
  }
}
