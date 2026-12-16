// Module Nguồn và bot (QT01, QT04): cấu hình nguồn, bộ đọc từng nguồn (adapter), lượt chạy bot tỷ giá, kết quả đọc.
// Đây là module đầu tiên dự kiến tách thành dịch vụ riêng (bot worker): nó chỉ ghi số qua cổng record của module tỷ giá
// và phát RateMissing, nên khi tách chỉ cần thay hai cổng đó bằng API/hàng đợi.
import type { Executor } from '../../kernel/db/database.js';
import { SourceRepository } from './infrastructure/source.repository.js';
import { RatesBot, type RatesBotDeps } from './application/rates-bot.js';
import { SourceCommands } from './application/commands.js';
import { SourceQueries } from './application/queries.js';
import { sourceRoutes } from './http/routes.js';
import type { BotRunLog } from '../news/index.js';

export type { RunOptions, RateReader } from './application/rates-bot.js';
export type { SourceEvent, RateMissing } from './domain/events.js';
export type SourcesModule = ReturnType<typeof createSourcesModule>;

export function createSourcesModule(deps: RatesBotDeps & { db: Executor }) {
  const repo = new SourceRepository(deps.db);
  const bot = new RatesBot(repo, deps);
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
    botListedSince: (from: string) => repo.botListedSince(from),
    monitoring: { listForAdmin: () => repo.listForAdmin(), latestPerSource: () => repo.latestPerSource(), recentRuns: () => repo.recentRuns(), lastFinished: (k: string) => repo.lastFinished(k) },
    routes: sourceRoutes(new SourceCommands(repo, deps.events, deps.db), new SourceQueries(repo)),
  };
}
