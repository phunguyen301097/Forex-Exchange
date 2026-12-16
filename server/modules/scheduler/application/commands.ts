// Command lịch chạy: một lượt định kỳ (bot tỷ giá, bot tin tức, tự chốt dự báo, dọn dữ liệu cũ), chạy bù, Quản trị bấm "Chạy ngay".
// Khoá job_lock chống chạy trùng giữa nhiều hàm serverless.
import type { Executor } from '../../../kernel/db/database.js';
import type { JobLock } from '../../../kernel/db/job-lock.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError } from '../../../kernel/http/errors.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { Input, RunBotInput } from '../../../../shared/contracts/inputs.js';
import type { RunOptions } from '../../sources/index.js';
import type { NewsRunOptions } from '../../news/index.js';
import { newsDue, tickStale } from '../domain/policy.js';
import type { SchedulerEvent } from '../domain/events.js';

export interface SchedulerDeps {
  db: Executor;
  events: EventPublisher<SchedulerEvent>;
  lock: JobLock;
  settings(): Promise<Settings>;
  runRates(o: RunOptions): Promise<any>;
  runNews(o: NewsRunOptions): Promise<any>;
  autoLockForecast(): Promise<unknown>;
  minutesSinceRun(kind: 'rates' | 'news'): Promise<number>;
  sourceExists(id: string): Promise<boolean>;
  purge(params: Settings['params']): Promise<void>;
}

export class SchedulerCommands {
  constructor(private readonly deps: SchedulerDeps) {}

  tick({ trigger = 'cron' }: { trigger?: string } = {}) {
    const d = this.deps;
    return d.lock.run('tick', 5, async () => {
      const { params } = await d.settings();
      const out: Record<string, unknown> = { rates: await d.runRates({ trigger }) };
      if (newsDue(await d.minutesSinceRun('news'), params.news.botMinutes)) out.news = await d.runNews({ trigger }).catch(e => ({ error: e.message }));
      out.forecast = await d.autoLockForecast().catch(e => ({ error: e.message }));
      await d.purge(params);
      return out;
    });
  }

  /** Khi người dùng mở ứng dụng: lần chạy gần nhất đã quá chu kỳ thì chạy bù (dự phòng khi lịch ngoài không gọi). */
  async tickIfStale() {
    const { params } = await this.deps.settings();
    if (!tickStale(await this.deps.minutesSinceRun('rates'), params.bot.tickMinutes)) return null;
    return this.tick({ trigger: 'lazy' });
  }

  /** Quản trị bấm "Chạy ngay": toàn bộ nguồn tỷ giá, một nguồn, hoặc bot tin tức. */
  async runNow(user: CurrentUser, { kind, sourceId }: Input<typeof RunBotInput>, ip: string | null) {
    const d = this.deps;
    if (kind === 'news') {
      const r = await d.runNews({ trigger: 'manual', user });
      await d.events.publish({ type: 'BotRunRequested', kind, sourceId: null, audit: { actor: user, type: 'Cấu hình', action: 'Chạy ngay bot tin tức', detail: r, ip } }, d.db);
      return r;
    }
    const ids = sourceId ? [sourceId] : null;
    if (ids && !(await d.sourceExists(ids[0]))) throw new HttpError(404, 'Không có nguồn này');
    const r: any = await d.lock.run('manual-run', 2, () => d.runRates({ trigger: 'manual', user, sourceIds: ids, force: true }));
    if (r.skipped) throw new HttpError(409, 'Đang có một lượt chạy khác, thử lại sau ít giây');
    await d.events.publish({ type: 'BotRunRequested', kind, sourceId, audit: { actor: user, type: 'Cấu hình', action: ids ? `Chạy ngay nguồn ${ids[0]}` : 'Chạy ngay toàn bộ nguồn tỷ giá', detail: { ok: r.ok, bad: r.bad }, ip } }, d.db);
    return r;
  }
}
