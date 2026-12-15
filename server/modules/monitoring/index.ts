// Module Giám sát (Quản trị › Tổng quan): tình trạng nguồn, lượt chạy bot, dung lượng CSDL, môi trường đang chạy.
// Chỉ đọc (query), gom từ module nguồn và vài con số tổng.
import type { Database } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import { route } from '../../kernel/http/router.js';
import { addDaysYmd, localDate, VN_TZ } from '../../kernel/time.js';

export interface MonitoringDeps {
  db: Database;
  sources: { listForAdmin(): Promise<any[]>; latestPerSource(): Promise<any[]>; recentRuns(): Promise<any[]>; lastFinished(kind: string): Promise<string | null> };
  flagsSince(from: string): Promise<any[]>;
}

export function createMonitoringModule(deps: MonitoringDeps) {
  async function overview() {
    const today = localDate(VN_TZ);
    const [srcs, latest, runs, lastNews, size, counts] = await Promise.all([
      deps.sources.listForAdmin(),
      deps.sources.latestPerSource(),
      deps.sources.recentRuns(),
      deps.sources.lastFinished('news'),
      (async () => (deps.db.kind === 'postgres' ? (await one<{ b: number }>(deps.db, `select pg_database_size(current_database())::bigint as b`))!.b : null))().catch(() => null),
      one(deps.db, `select (select count(*) from rate)::int as rates, (select count(*) from app_user where active)::int as users, (select count(*) from alert where open)::int as open_alerts, (select count(*) from news_item)::int as news`),
    ]);
    const todayRates = await deps.flagsSince(addDaysYmd(today, -1));
    return {
      today, sources: srcs, latest, runs, lastNews, dbBytes: size, counts, todayRates,
      health: {
        db: deps.db.kind, cronSecret: !!process.env.CRON_SECRET, env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
        commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null, branch: process.env.VERCEL_GIT_COMMIT_REF || null,
        lastTick: runs.find(r => r.kind === 'rates')?.started_at || null,
      },
    };
  }
  return { routes: [route('GET', 'admin/overview', 'audit', () => overview())] };
}
