// Module Lịch chạy: việc định kỳ (bot tỷ giá, bot tin tức, tự chốt dự báo, dọn dữ liệu cũ).
// Gọi từ /api/cron/tick (GitHub Actions hoặc lịch ngoài, khoá CRON_SECRET), hoặc tự chạy bù khi có người mở ứng dụng
// mà lần chạy trước đã quá hạn. Khoá job_lock chống chạy trùng giữa nhiều hàm serverless.
import { timingSafeEqual } from 'node:crypto';
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import type { JobLock } from '../../kernel/db/job-lock.js';
import { HttpError } from '../../kernel/http/errors.js';
import { route, type Req } from '../../kernel/http/router.js';
import type { Settings } from '../../../shared/contracts/settings.js';
import type { RunOptions } from '../sources/index.js';

export interface SchedulerDeps {
  db: Executor;
  audit: AuditTrail;
  lock: JobLock;
  settings(): Promise<Settings>;
  runRates(o: RunOptions): Promise<any>;
  runNews(o: { trigger?: string; user?: { id: number } | null }): Promise<any>;
  autoLockForecast(): Promise<unknown>;
  minutesSinceRun(kind: 'rates' | 'news'): Promise<number>;
  sourceExists(id: string): Promise<boolean>;
  purge(params: Settings['params']): Promise<void>;
}

function checkSecret(req: Req) {
  const want = process.env.CRON_SECRET || '';
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!want || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new HttpError(401, 'Sai khoá gọi lịch chạy');
}

export function createSchedulerModule(deps: SchedulerDeps) {
  async function tick({ trigger = 'cron' }: { trigger?: string } = {}) {
    return deps.lock.run('tick', 5, async () => {
      const { params } = await deps.settings();
      const out: Record<string, unknown> = { rates: await deps.runRates({ trigger }) };
      if ((await deps.minutesSinceRun('news')) >= params.news.botMinutes - 0.5) out.news = await deps.runNews({ trigger }).catch(e => ({ error: e.message }));
      out.forecast = await deps.autoLockForecast().catch(e => ({ error: e.message }));
      await deps.purge(params);
      return out;
    });
  }

  /** Khi người dùng mở ứng dụng: lần chạy gần nhất đã quá chu kỳ thì chạy bù (dự phòng khi lịch ngoài không gọi). */
  async function tickIfStale() {
    const { params } = await deps.settings();
    if ((await deps.minutesSinceRun('rates')) < params.bot.tickMinutes * 1.5) return null;
    return tick({ trigger: 'lazy' });
  }

  const cronTick = async ({ req }: { req: Req }) => {
    checkSecret(req);
    const r = await tick({ trigger: 'cron' });
    return { ok: true, ...r };
  };

  return {
    tick,
    tickIfStale,
    routes: [
      route('GET', 'cron/tick', 'cron', cronTick),
      route('POST', 'cron/tick', 'cron', cronTick),
      route('GET', 'health', 'public', async () => {
        const r = await one(deps.db, 'select now() as now');
        return { ok: true, db: !!r };
      }),
      // Quản trị bấm "Chạy ngay": toàn bộ nguồn tỷ giá, một nguồn, hoặc bot tin tức
      route('POST', 'admin/bot/run', 'config', async ({ user, body, ip }) => {
        if (body.kind === 'news') {
          const r = await deps.runNews({ trigger: 'manual', user });
          await deps.audit.record({ actor: user, type: 'Cấu hình', action: 'Chạy ngay bot tin tức', detail: r, ip });
          return r;
        }
        const ids = body.sourceId ? [String(body.sourceId)] : null;
        if (ids && !(await deps.sourceExists(ids[0]))) throw new HttpError(404, 'Không có nguồn này');
        const r: any = await deps.lock.run('manual-run', 2, () => deps.runRates({ trigger: 'manual', user, sourceIds: ids, force: true }));
        if (r.skipped) throw new HttpError(409, 'Đang có một lượt chạy khác, thử lại sau ít giây');
        await deps.audit.record({ actor: user, type: 'Cấu hình', action: ids ? `Chạy ngay nguồn ${ids[0]}` : 'Chạy ngay toàn bộ nguồn tỷ giá', detail: { ok: r.ok, bad: r.bad }, ip });
        return r;
      }),
    ],
  };
}
