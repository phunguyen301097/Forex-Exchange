// Command dự báo (TN10, TN11): chốt phiên bản kế hoạch phần mềm dự báo (tay hoặc tự động đầu tháng), ghi lượt chạy dự báo.
// Bộ mô hình dùng chung với trình duyệt nằm ở shared/forecast.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { bad } from '../../../kernel/http/errors.js';
import { localDate, VN_TZ } from '../../../kernel/time.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { Input, LockForecastInput, ForecastRunInput } from '../../../../shared/contracts/inputs.js';
import { runForecast } from '../../../../shared/forecast/index.js';
import { cleanLockVals, dailySeries, monthEnds, type ForecastVals } from '../domain/series.js';
import type { ForecastEvent } from '../domain/events.js';
import type { ForecastRepository } from '../infrastructure/forecast.repository.js';

export interface ForecastDeps {
  db: Executor;
  events: EventPublisher<ForecastEvent>;
  markets(): Promise<Market[]>;
  marketIds(): Promise<string[]>;
  settings(): Promise<Settings>;
  /** Chuỗi số niêm yết theo ngày của một thị trường (module tỷ giá). */
  series(marketId: string): Promise<{ d: string; mid: number }[]>;
}

export class ForecastCommands {
  constructor(private readonly repo: ForecastRepository, private readonly deps: ForecastDeps) {}

  /** Lịch chạy: đầu mỗi tháng tự chốt một phiên bản (số dự báo cuối các tháng còn lại trong năm). */
  async autoLock(now = new Date()) {
    const today = localDate(VN_TZ, now), first = today.slice(0, 8) + '01';
    if (await this.repo.hasVersionSince(first)) return { skipped: 'đã có phiên bản tháng này' };
    const { params } = await this.deps.settings();
    const markets = await this.deps.markets();
    const vals: ForecastVals = {};
    for (const m of markets) {
      const s = dailySeries(await this.deps.series(m.id), localDate(VN_TZ));
      if (s.vals.length < params.forecast.minPoints) continue;
      const f = runForecast({ id: m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, usI: params.forecast.usI, usPi: params.forecast.usPi, dates: s.dates, vals: s.vals, years: params.forecast.yearsAhead });
      vals[m.id] = monthEnds(f.hz);
    }
    if (!Object.keys(vals).length) return { skipped: 'chưa đủ dữ liệu lịch sử để dự báo' };
    const v = await this.repo.nextVersion();
    await this.repo.insertVersion(v, today, 'Hệ thống', 'Tự động đầu tháng', vals);
    await this.deps.events.publish({ type: 'ForecastLocked', v, how: 'Tự động đầu tháng', markets: Object.keys(vals).length }, this.deps.db);
    return { locked: v };
  }

  /** Chốt tay. Số dự báo do trình duyệt của chuyên viên tính, lưu thành phiên bản không đổi. */
  async lock(user: CurrentUser, input: Input<typeof LockForecastInput>, ip: string | null) {
    const clean = cleanLockVals(input.vals, new Set(await this.deps.marketIds()));
    if (!Object.keys(clean).length) throw bad('Không có số dự báo hợp lệ');
    const v = await this.repo.nextVersion();
    await this.repo.insertVersion(v, localDate(VN_TZ), user.name, 'Chốt tay', clean);
    await this.deps.events.publish({ type: 'ForecastLocked', v, how: 'Chốt tay', markets: Object.keys(clean).length,
      audit: { actor: user, type: 'Kế hoạch', action: `Chốt kế hoạch phần mềm dự báo phiên bản v${v} cho ${Object.keys(clean).length} thị trường`, ip } }, this.deps.db);
    return { v };
  }

  async logRun(user: CurrentUser, { ms, scope, horizon }: Input<typeof ForecastRunInput>, ip: string | null) {
    await this.repo.logRun(user.name, ms, scope, horizon);
    await this.deps.events.publish({ type: 'ForecastRunLogged', ms,
      audit: { actor: user, type: 'Dự báo', action: `Chạy lại dự báo và kiểm định ngược: ${scope}`, ip } }, this.deps.db);
    return { ok: true };
  }
}
