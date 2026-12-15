// Module Nguồn và bot (QT01, QT04): cấu hình nguồn, bộ đọc từng nguồn (adapter), lượt chạy bot tỷ giá, kết quả đọc.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { route } from '../../kernel/http/router.js';
import { SourceRepository } from './infrastructure/source.repository.js';
import { RatesBot, type RatesBotDeps } from './application/rates-bot.js';
import { SourceConfig } from './application/source-config.js';
import type { BotRunLog } from '../news/index.js';

export type { RunOptions, RateReader } from './application/rates-bot.js';
export type SourcesModule = ReturnType<typeof createSourcesModule>;

export function createSourcesModule(deps: RatesBotDeps & { db: Executor; audit: AuditTrail }) {
  const repo = new SourceRepository(deps.db);
  const bot = new RatesBot(repo, deps);
  const config = new SourceConfig(repo, deps.audit);
  const runs: BotRunLog = {
    start: (kind, trigger, userId) => repo.startRun(kind, trigger, userId),
    finish: (id, summary) => repo.finishRun(id, summary),
    result: (id, sourceId, r) => repo.insertResult(id, sourceId, r),
    latestNews: () => repo.latestNews(),
    lastFinished: kind => repo.lastFinished(kind),
  };
  return {
    bot,
    runs,
    exists: (id: string) => repo.exists(id),
    minutesSinceRun: (kind: string) => repo.minutesSinceRun(kind),
    purgeResults: (days: number) => repo.purge(days),
    monitoring: { listForAdmin: () => repo.listForAdmin(), latestPerSource: () => repo.latestPerSource(), recentRuns: () => repo.recentRuns(), lastFinished: (k: string) => repo.lastFinished(k) },
    routes: [
      route('GET', 'admin/sources', 'config', () => config.list()),
      route('PUT', 'admin/sources/:id', 'config', ({ user, params, body, ip }) => config.update(user, params.id, body, ip)),
      route('GET', 'admin/bot/results', 'audit', ({ query }) => {
        const days = Math.min(30, Math.max(1, parseInt(query.days, 10) || 2));
        return repo.results(days, query.source ? String(query.source) : null);
      }),
    ],
  };
}
