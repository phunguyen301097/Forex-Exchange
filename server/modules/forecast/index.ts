// Module Dự báo (TN10, TN11): chốt phiên bản kế hoạch phần mềm dự báo (tay hoặc tự động đầu tháng), ghi lượt chạy dự báo.
// Bộ mô hình dùng chung với trình duyệt nằm ở shared/forecast/engine.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import { bad } from '../../kernel/http/errors.js';
import { route, type CurrentUser } from '../../kernel/http/router.js';
import { addDaysYmd, isWeekendYmd, localDate, VN_TZ } from '../../kernel/time.js';
import type { Market } from '../../../shared/contracts/catalog.js';
import type { Settings } from '../../../shared/contracts/settings.js';
import { runForecast } from '../../../shared/forecast/engine.js';

type Vals = Record<string, Record<string, number>>;

class ForecastRepository {
  constructor(private readonly db: Executor) {}
  async nextVersion() { return ((await one<{ v: number | null }>(this.db, `select max(v) as v from forecast_version`))?.v || 0) + 1; }
  async insertVersion(v: number, at: string, byName: string, how: string, vals: Vals) {
    await this.db.query(`insert into forecast_version(v, at, by_name, how, vals) values ($1, $2, $3, $4, $5::text::jsonb)`, [v, at, byName, how, JSON.stringify(vals)]);
  }
  async hasVersionSince(d: string) { return !!(await one(this.db, `select 1 as x from forecast_version where at >= $1 limit 1`, [d])); }
  async logRun(userName: string, ms: number, scope: string, horizon: string) {
    await this.db.query(`insert into forecast_run(user_name, ms, scope, horizon) values ($1,$2,$3,$4)`, [userName, ms, scope, horizon]);
  }
}

export function createForecastModule(deps: {
  db: Executor; audit: AuditTrail; markets(): Promise<Market[]>; marketIds(): Promise<string[]>; settings(): Promise<Settings>;
  series(marketId: string): Promise<{ d: string; mid: number }[]>;
}) {
  const repo = new ForecastRepository(deps.db);

  // Chuỗi trung bình theo phiên (thứ Hai–thứ Sáu) của một thị trường, ngày nghỉ lấy số ngày gần nhất trước đó (QT06)
  async function dailySeries(marketId: string) {
    const rows = await deps.series(marketId);
    if (!rows.length) return { dates: [] as number[], vals: [] as number[] };
    const by = new Map(rows.map(r => [r.d, r.mid]));
    const dates: number[] = [], vals: number[] = [];
    let last: number | null = null;
    for (let d = rows[0].d, end = localDate(VN_TZ); d <= end; d = addDaysYmd(d, 1)) {
      if (by.has(d)) last = by.get(d)!;
      if (isWeekendYmd(d) || last == null) continue;
      const [y, m, dd] = d.split('-').map(Number);
      dates.push(new Date(y, m - 1, dd).getTime());
      vals.push(last);
    }
    return { dates, vals };
  }

  /** Command (lịch chạy): đầu mỗi tháng tự chốt một phiên bản (số dự báo cuối các tháng còn lại trong năm). */
  async function autoLock(now = new Date()) {
    const today = localDate(VN_TZ, now), first = today.slice(0, 8) + '01';
    if (await repo.hasVersionSince(first)) return { skipped: 'đã có phiên bản tháng này' };
    const { params } = await deps.settings();
    const markets = await deps.markets();
    const vals: Vals = {};
    for (const m of markets) {
      const s = await dailySeries(m.id);
      if (s.vals.length < params.forecast.minPoints) continue;
      const f = runForecast({ id: m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, usI: params.forecast.usI, usPi: params.forecast.usPi, dates: s.dates, vals: s.vals, years: params.forecast.yearsAhead });
      vals[m.id] = {};
      for (const z of f.hz.filter((z: any) => z.kinds.includes('month'))) { const d = new Date(z.t); vals[m.id][`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] = z.ens; }
    }
    if (!Object.keys(vals).length) return { skipped: 'chưa đủ dữ liệu lịch sử để dự báo' };
    const v = await repo.nextVersion();
    await repo.insertVersion(v, today, 'Hệ thống', 'Tự động đầu tháng', vals);
    return { locked: v };
  }

  /** Command: chốt tay. Số dự báo do trình duyệt của chuyên viên tính, lưu thành phiên bản không đổi. */
  async function lock(user: CurrentUser, body: any, ip: string | null) {
    const vals = body?.vals;
    if (!vals || typeof vals !== 'object') throw bad('Thiếu số dự báo');
    const ids = new Set(await deps.marketIds());
    const clean: Vals = {};
    for (const [mk, mv] of Object.entries<any>(vals)) {
      if (!ids.has(mk) || typeof mv !== 'object') continue;
      clean[mk] = {};
      for (const [k, v] of Object.entries(mv)) if (/^\d{4}-\d{2}$/.test(k) && Number(v) > 0) clean[mk][k] = Number(v);
    }
    if (!Object.keys(clean).length) throw bad('Không có số dự báo hợp lệ');
    const v = await repo.nextVersion();
    await repo.insertVersion(v, localDate(VN_TZ), user.name, 'Chốt tay', clean);
    await deps.audit.record({ actor: user, type: 'Kế hoạch', action: `Chốt kế hoạch phần mềm dự báo phiên bản v${v} cho ${Object.keys(clean).length} thị trường`, ip });
    return { v };
  }

  async function logRun(user: CurrentUser, body: any, ip: string | null) {
    await repo.logRun(user.name, Math.round(Number(body?.ms) || 0), String(body.scope || '').slice(0, 100), String(body.horizon || '').slice(0, 200));
    await deps.audit.record({ actor: user, type: 'Dự báo', action: `Chạy lại dự báo và kiểm định ngược: ${String(body.scope || '').slice(0, 100)}`, ip });
    return { ok: true };
  }

  return {
    autoLock,
    dailySeries,
    routes: [
      route('POST', 'forecast/lock', 'forecast', ({ user, body, ip }) => lock(user, body, ip)),
      route('POST', 'forecast/runs', 'forecast', ({ user, body, ip }) => logRun(user, body, ip)),
    ],
  };
}
