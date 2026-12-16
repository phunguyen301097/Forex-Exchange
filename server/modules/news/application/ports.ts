// Cổng sang module khác mà module tin tức cần.
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { readNews } from '../infrastructure/news-readers.js';

export type NewsReader = typeof readNews;
/** Cổng sang module bot: ghi lượt chạy và kết quả từng nguồn (bảng bot_run, bot_result do module nguồn quản lý). */
export interface BotRunLog {
  start(kind: 'rates' | 'news', trigger: string, userId: number | null): Promise<number>;
  finish(runId: number, summary: unknown): Promise<void>;
  result(runId: number, sourceId: string, r: { status: string; reason?: string | null; http?: number | null; ms?: number | null; note?: string | null; url?: string | null }): Promise<void>;
  latestNews(): Promise<any[]>;
  lastFinished(kind: 'news'): Promise<string | null>;
}
export interface NewsDeps { settings(): Promise<Settings>; runs: BotRunLog }
