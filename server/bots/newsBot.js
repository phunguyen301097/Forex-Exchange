// Bot tin tức: đọc GDELT và RSS trang NHTW, lưu tin mới vào cơ sở dữ liệu (trùng địa chỉ thì bỏ qua).
import { q, one } from '../db.js';
import { readNews as realRead } from './newsReaders.js';
import { getSettings } from '../settings.js';

export async function runNews({ trigger = 'cron', user = null, read = realRead } = {}) {
  const { params } = await getSettings();
  const run = await one(`insert into bot_run(kind, trigger, user_id) values ('news', $1, $2) returning id`, [trigger, user?.id || null]);
  const data = await read(params.news.lookbackHours);
  const items = [
    ...(data.gdelt.items || []).map(i => ({ ...i, source: 'GDELT' })),
    ...data.cb.flatMap(c => (c.items || []).map(i => ({ ...i, source: c.name, tags: ['Thông cáo NHTW'] }))),
  ].filter(i => i.url && i.title && i.m);
  let added = 0;
  for (const i of items) {
    const r = await q(`insert into news_item(market_id, title, url, domain, lang, country, published_at, tags, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (url) do nothing returning id`, [i.m, i.title.slice(0, 500), i.url.slice(0, 1000), i.domain || null, i.lang || null, i.country || null, i.at || null, i.tags || [], i.source]);
    added += r.length;
  }
  const g = data.gdelt;
  const rows = [
    { id: 'gdelt', status: g.status, reason: g.reason || null, http: g.http || null, ms: g.ms || null, note: g.status === 'ok' ? `${g.raw} bài khớp từ khoá, ${g.items.length} bài gắn được thị trường` : null, url: g.url },
    ...data.cb.map(c => ({ id: 'cb-' + c.id, status: c.status, reason: c.reason || c.rssReason || null, http: c.http || null, ms: c.ms || null,
      note: c.status !== 'ok' ? null : c.rss ? `Có RSS, ${c.items?.length || 0} tin` : 'Không có RSS', url: c.url })),
  ];
  for (const r of rows) await q(`insert into bot_result(run_id, source_id, status, reason, http, ms, note, url) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [run.id, 'news:' + r.id, r.status, r.reason, r.http, r.ms, r.note, r.url]);
  await q(`delete from news_item where fetched_at < now() - ($1 || ' days')::interval`, [String(params.news.keepDays)]);
  const summary = { found: items.length, added, ok: rows.filter(r => r.status === 'ok').length, bad: rows.filter(r => r.status !== 'ok').length };
  await q(`update bot_run set finished_at = now(), summary = $2::text::jsonb where id = $1`, [run.id, JSON.stringify(summary)]);
  return { runId: run.id, ...summary };
}
