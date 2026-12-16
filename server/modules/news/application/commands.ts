// Command bot tin tức (G5.5): đọc GDELT và RSS trang NHTW, lưu tin mới, ghi kết quả từng nguồn, dọn tin cũ.
import { readNews as realRead } from '../infrastructure/news-readers.js';
import type { NewsRepository } from '../infrastructure/news.repository.js';
import { collectNews } from '../domain/news.js';
import type { NewsDeps, NewsReader } from './ports.js';

export interface NewsRunOptions { trigger?: string; user?: { id: number } | null; read?: NewsReader }

export class NewsCommands {
  constructor(private readonly repo: NewsRepository, private readonly deps: NewsDeps) {}

  /** Lịch chạy hoặc Quản trị bấm Chạy ngay. read: thay bộ đọc thật khi kiểm thử. */
  async run({ trigger = 'cron', user = null, read = realRead }: NewsRunOptions = {}) {
    const { params } = await this.deps.settings();
    const runId = await this.deps.runs.start('news', trigger, user?.id || null);
    const { items, outcomes } = collectNews(await read(params.news.lookbackHours));
    let added = 0;
    for (const i of items) added += await this.repo.insert(i);
    for (const r of outcomes) await this.deps.runs.result(runId, 'news:' + r.id, r);
    await this.repo.purge(params.news.keepDays);
    const summary = { found: items.length, added, ok: outcomes.filter(r => r.status === 'ok').length, bad: outcomes.filter(r => r.status !== 'ok').length };
    await this.deps.runs.finish(runId, summary);
    return { runId, ...summary };
  }
}
