// SQL của bảng news_item.
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { CollectedItem } from '../domain/news.js';
import type { NewsItem } from '../../../../shared/contracts/news.js';

export class NewsRepository {
  constructor(private readonly db: Executor) {}
  /** Trùng địa chỉ thì bỏ qua; trả 1 nếu thêm được tin mới. */
  async insert(i: CollectedItem) {
    return (await this.db.query(`insert into news_item(market_id, title, url, domain, lang, country, published_at, tags, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (url) do nothing returning id`, [i.m, i.title.slice(0, 500), i.url.slice(0, 1000), i.domain || null, i.lang || null, i.country || null, i.at || null, i.tags || [], i.source])).length;
  }
  async purge(days: number) { await this.db.query(`delete from news_item where fetched_at < now() - ($1 || ' days')::interval`, [String(days)]); }
  recent(hours: number) {
    return this.db.query<NewsItem & Record<string, unknown>>(`select market_id as m, title, url, domain, lang, published_at as at, tags, source as src from news_item
    where coalesce(published_at, fetched_at) > now() - ($1 || ' hours')::interval order by coalesce(published_at, fetched_at) desc limit 400`, [String(hours)]);
  }
  stats() { return one<{ n: number; at: string | null }>(this.db, `select count(*)::int as n, max(fetched_at) as at from news_item`); }
}
