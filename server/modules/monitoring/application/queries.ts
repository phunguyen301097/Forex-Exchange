// Query Quản trị › Tổng quan: tình trạng nguồn, lượt chạy bot, dung lượng CSDL, môi trường đang chạy. Chạy song song.
import { addDaysYmd, localDate, VN_TZ } from '../../../kernel/time.js';
import type { MonitoringReadModel } from '../infrastructure/monitoring.read-model.js';

export interface MonitoringDeps {
  sources: { listForAdmin(): Promise<any[]>; latestPerSource(): Promise<any[]>; recentRuns(): Promise<any[]>; lastFinished(kind: string): Promise<string | null> };
  flagsSince(from: string): Promise<any[]>;
}

export class MonitoringQueries {
  constructor(private readonly rm: MonitoringReadModel, private readonly deps: MonitoringDeps) {}

  async overview() {
    const today = localDate(VN_TZ);
    const [srcs, latest, runs, lastNews, size, counts] = await Promise.all([
      this.deps.sources.listForAdmin(),
      this.deps.sources.latestPerSource(),
      this.deps.sources.recentRuns(),
      this.deps.sources.lastFinished('news'),
      this.rm.dbBytes().catch(() => null),
      this.rm.counts(),
    ]);
    const todayRates = await this.deps.flagsSince(addDaysYmd(today, -1));
    return {
      today, sources: srcs, latest, runs, lastNews, dbBytes: size, counts, todayRates,
      health: {
        db: this.rm.kind, cronSecret: !!process.env.CRON_SECRET, env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
        commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null, branch: process.env.VERCEL_GIT_COMMIT_REF || null,
        lastTick: runs.find(r => r.kind === 'rates')?.started_at || null,
      },
    };
  }
}
