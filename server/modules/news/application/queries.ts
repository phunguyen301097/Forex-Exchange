// Query tin tức: trang Tin tức (tin trong số giờ gần nhất), Quản trị › Bot tin tức (tình trạng từng nguồn).
import { NEWS_SOURCES } from '../infrastructure/news-readers.js';
import type { NewsRepository } from '../infrastructure/news.repository.js';
import type { NewsDeps } from './ports.js';

export class NewsQueries {
  constructor(private readonly repo: NewsRepository, private readonly deps: NewsDeps) {}

  /** hours: không gửi thì lấy tham số hệ thống; giới hạn 6 giờ – 30 ngày. */
  async list(hours?: number) {
    const { params } = await this.deps.settings();
    const h = Math.min(24 * 30, Math.max(6, hours || params.news.lookbackHours));
    const items = await this.repo.recent(h);
    return { hours: h, items, updatedAt: await this.deps.runs.lastFinished('news') };
  }

  async sources() {
    const latest = await this.deps.runs.latestNews();
    const by = Object.fromEntries(latest.map(r => [r.source_id.slice(5), r]));
    const counts = (await this.repo.stats())!;
    return { sources: NEWS_SOURCES.map(s => ({ ...s, last: by[s.id] || null })), items: counts.n, lastItemAt: counts.at };
  }
}
