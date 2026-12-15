// Module Tin tức (G5.5): bot đọc GDELT và RSS trang NHTW, lưu tin mới (trùng địa chỉ thì bỏ qua); trang Tin tức đọc lại.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import { route } from '../../kernel/http/router.js';
import type { Settings } from '../../../shared/contracts/settings.js';
import { readNews as realRead, NEWS_SOURCES } from './infrastructure/news-readers.js';

export type NewsReader = typeof realRead;
/** Cổng sang module bot: ghi lượt chạy và kết quả từng nguồn (bảng bot_run, bot_result do module nguồn quản lý). */
export interface BotRunLog {
  start(kind: 'rates' | 'news', trigger: string, userId: number | null): Promise<number>;
  finish(runId: number, summary: unknown): Promise<void>;
  result(runId: number, sourceId: string, r: { status: string; reason?: string | null; http?: number | null; ms?: number | null; note?: string | null; url?: string | null }): Promise<void>;
  latestNews(): Promise<any[]>;
  lastFinished(kind: 'news'): Promise<string | null>;
}

class NewsRepository {
  constructor(private readonly db: Executor) {}
  async insert(i: any) {
    return (await this.db.query(`insert into news_item(market_id, title, url, domain, lang, country, published_at, tags, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (url) do nothing returning id`, [i.m, i.title.slice(0, 500), i.url.slice(0, 1000), i.domain || null, i.lang || null, i.country || null, i.at || null, i.tags || [], i.source])).length;
  }
  async purge(days: number) { await this.db.query(`delete from news_item where fetched_at < now() - ($1 || ' days')::interval`, [String(days)]); }
  recent(hours: number) {
    return this.db.query(`select market_id as m, title, url, domain, lang, published_at as at, tags, source as src from news_item
    where coalesce(published_at, fetched_at) > now() - ($1 || ' hours')::interval order by coalesce(published_at, fetched_at) desc limit 400`, [String(hours)]);
  }
  stats() { return one<{ n: number; at: string | null }>(this.db, `select count(*)::int as n, max(fetched_at) as at from news_item`); }
}

export function createNewsModule(deps: { db: Executor; audit: AuditTrail; settings(): Promise<Settings>; runs: BotRunLog }) {
  const repo = new NewsRepository(deps.db);

  /** Command (lịch chạy hoặc Quản trị bấm Chạy ngay). read: thay bộ đọc thật khi kiểm thử. */
  async function run({ trigger = 'cron', user = null, read = realRead }: { trigger?: string; user?: { id: number } | null; read?: NewsReader } = {}) {
    const { params } = await deps.settings();
    const runId = await deps.runs.start('news', trigger, user?.id || null);
    const data = await read(params.news.lookbackHours);
    const items = [
      ...(data.gdelt.items || []).map((i: any) => ({ ...i, source: 'GDELT' })),
      ...data.cb.flatMap((c: any) => (c.items || []).map((i: any) => ({ ...i, source: c.name, tags: ['Thông cáo NHTW'] }))),
    ].filter(i => i.url && i.title && i.m);
    let added = 0;
    for (const i of items) added += await repo.insert(i);
    const g: any = data.gdelt;
    const rows = [
      { id: 'gdelt', status: g.status, reason: g.reason || null, http: g.http || null, ms: g.ms || null, note: g.status === 'ok' ? `${g.raw} bài khớp từ khoá, ${g.items.length} bài gắn được thị trường` : null, url: g.url },
      ...data.cb.map((c: any) => ({ id: 'cb-' + c.id, status: c.status, reason: c.reason || c.rssReason || null, http: c.http || null, ms: c.ms || null,
        note: c.status !== 'ok' ? null : c.rss ? `Có RSS, ${c.items?.length || 0} tin` : 'Không có RSS', url: c.url })),
    ];
    for (const r of rows) await deps.runs.result(runId, 'news:' + r.id, r);
    await repo.purge(params.news.keepDays);
    const summary = { found: items.length, added, ok: rows.filter(r => r.status === 'ok').length, bad: rows.filter(r => r.status !== 'ok').length };
    await deps.runs.finish(runId, summary);
    return { runId, ...summary };
  }

  async function list(query: Record<string, string>) {
    const { params } = await deps.settings();
    const hours = Math.min(24 * 30, Math.max(6, parseInt(query.hours, 10) || params.news.lookbackHours));
    const items = await repo.recent(hours);
    return { hours, items, updatedAt: await deps.runs.lastFinished('news') };
  }

  async function sources() {
    const latest = await deps.runs.latestNews();
    const by = Object.fromEntries(latest.map(r => [r.source_id.slice(5), r]));
    const counts = (await repo.stats())!;
    return { sources: NEWS_SOURCES.map(s => ({ ...s, last: by[s.id] || null })), items: counts.n, lastItemAt: counts.at };
  }

  return {
    run,
    routes: [
      route('GET', 'news', 'view', ({ query }) => list(query)),
      route('GET', 'admin/bot/news', 'audit', () => sources()),
    ],
  };
}
