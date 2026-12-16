// Quy tắc gom tin từ một lượt đọc (thuần): tin cần đủ địa chỉ, tiêu đề, thị trường; tóm tắt kết quả từng nguồn cho Quản trị.
export interface CollectedItem { m: string; title: string; url: string; domain?: string; lang?: string; country?: string; at?: string | null; tags?: string[]; source: string }
export interface SourceOutcome { id: string; status: string; reason: string | null; http: number | null; ms: number | null; note: string | null; url?: string | null }

/** data: kết quả đọc GDELT và trang các NHTW (bộ đọc ở infrastructure/news-readers.ts). */
export function collectNews(data: { gdelt: any; cb: any[] }): { items: CollectedItem[]; outcomes: SourceOutcome[] } {
  const items: CollectedItem[] = [
    ...(data.gdelt.items || []).map((i: any) => ({ ...i, source: 'GDELT' })),
    ...data.cb.flatMap((c: any) => (c.items || []).map((i: any) => ({ ...i, source: c.name, tags: ['Thông cáo NHTW'] }))),
  ].filter(i => i.url && i.title && i.m);
  const g = data.gdelt;
  const outcomes: SourceOutcome[] = [
    { id: 'gdelt', status: g.status, reason: g.reason || null, http: g.http || null, ms: g.ms || null, note: g.status === 'ok' ? `${g.raw} bài khớp từ khoá, ${g.items.length} bài gắn được thị trường` : null, url: g.url },
    ...data.cb.map((c: any) => ({ id: 'cb-' + c.id, status: c.status, reason: c.reason || c.rssReason || null, http: c.http || null, ms: c.ms || null,
      note: c.status !== 'ok' ? null : c.rss ? `Có RSS, ${c.items?.length || 0} tin` : 'Không có RSS', url: c.url })),
  ];
  return { items, outcomes };
}
