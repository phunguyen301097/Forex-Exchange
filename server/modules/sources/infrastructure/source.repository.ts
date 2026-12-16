// SQL của bảng source (cấu hình nguồn), bot_run (lượt chạy) và bot_result (kết quả đọc từng nguồn).
import type { Executor, Row } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';
import type { Source } from '../../../../shared/contracts/catalog.js';

export type SourceWithMarket = Source & { market_name: string; tz: string; cur: string; dec: number; intra: boolean };

export class SourceRepository {
  constructor(private readonly db: Executor) {}

  listWithMarket() { return this.db.query<SourceWithMarket>(`select s.*, m.name as market_name, m.tz, m.cur, m.dec, m.intra from source s join market m on m.id = s.market_id where m.active order by m.ord, s.kind`); }
  /** Quản trị › Nguồn: giữ đúng các cột như trước (không kèm cur, dec, intra). */
  listForAdmin() { return this.db.query(`select s.*, m.name as market_name, m.tz from source s join market m on m.id = s.market_id where m.active order by m.ord, s.kind`); }
  byId(id: string) { return one<Row>(this.db, `select * from source where id = $1`, [id]); }
  async exists(id: string) { return !!(await one(this.db, 'select 1 as x from source where id = $1', [id])); }
  async update(id: string, v: { name: string; lvl: string; rule: string | null; run_at: string; run_at2: string | null; lag: number; retry: number; gap: number; fallback: string; enabled: boolean; deadline: string; opts: Record<string, unknown>; reader?: string; url?: string }) {
    await this.db.query(`update source set name=$2, lvl=$3, rule=$4, run_at=$5, lag=$6, retry=$7, gap=$8, fallback=$9, enabled=$10, run_at2=$11, deadline=$12, opts=$13::text::jsonb, reader=coalesce($14, reader), url=coalesce($15, url), updated_at=now() where id=$1`,
      [id, v.name, v.lvl, v.rule, v.run_at, v.lag, v.retry, v.gap, v.fallback, v.enabled, v.run_at2, v.deadline, JSON.stringify(v.opts), v.reader ?? null, v.url ?? null]);
  }

  /* ---------- Lượt chạy và kết quả ---------- */
  async startRun(kind: 'rates' | 'news', trigger: string, userId: number | null) {
    return (await one<{ id: number }>(this.db, `insert into bot_run(kind, trigger, user_id) values ($1, $2, $3) returning id`, [kind, trigger, userId]))!.id;
  }
  async finishRun(id: number, summary: unknown) {
    await this.db.query(`update bot_run set finished_at = now(), summary = $2::text::jsonb where id = $1`, [id, JSON.stringify(summary)]);
  }
  async insertResult(runId: number, sourceId: string, r: { status: string; reason?: string | null; http?: number | null; ms?: number | null; buy?: number | null; sell?: number | null; srcDate?: string | null; srcTime?: string | null; note?: string | null; url?: string | null }) {
    await this.db.query(`insert into bot_result(run_id, source_id, status, reason, http, ms, buy, sell, src_date, src_time, note, url) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [runId, sourceId, r.status, r.reason || null, r.http || null, r.ms || null, r.buy ?? null, r.sell ?? null, r.srcDate || null, r.srcTime || null, r.note || null, r.url || null]);
  }
  minutesSinceLastTry(sourceId: string) {
    return one<{ mins: number }>(this.db, `select extract(epoch from (now() - at)) / 60 as mins from bot_result where source_id = $1 order by at desc limit 1`, [sourceId]);
  }
  recentFailures(sourceId: string) {
    return this.db.query<{ at: string }>(`select at from bot_result where source_id = $1 and at > now() - interval '30 hours' and status not in ('ok', 'stale') order by at desc limit 50`, [sourceId]);
  }
  async minutesSinceRun(kind: string) {
    const r = await one<{ m: number }>(this.db, `select extract(epoch from (now() - started_at)) / 60 as m from bot_run where kind = $1 order by started_at desc limit 1`, [kind]);
    return r ? r.m : Infinity;
  }
  async lastFinished(kind: string) { return (await one<{ at: string | null }>(this.db, `select max(finished_at) as at from bot_run where kind = $1`, [kind]))?.at || null; }
  latestPerSource() {
    return this.db.query(`select distinct on (source_id) source_id, at, status, reason, http, ms, buy, sell, src_date::text as src_date, src_time, note, url from bot_result order by source_id, at desc`);
  }
  latestNews() {
    return this.db.query(`select distinct on (source_id) source_id, at, status, reason, http, ms, note, url from bot_result where source_id like 'news:%' order by source_id, at desc`);
  }
  recentRuns() { return this.db.query(`select id, kind, trigger, started_at, finished_at, summary from bot_run order by started_at desc limit 30`); }
  results(days: number, src: string | null) {
    return this.db.query(`select r.id, r.source_id, r.at, r.status, r.reason, r.http, r.ms, r.buy, r.sell, r.src_date::text as src_date, r.src_time, r.note, r.url, b.trigger
    from bot_result r left join bot_run b on b.id = r.run_id where r.at > now() - ($1 || ' days')::interval ${src ? 'and r.source_id = $2' : ''} order by r.at desc limit 500`, src ? [String(days), src] : [String(days)]);
  }
  /** Số niêm yết bot đọc được (ok, stale) theo ngày công bố của nguồn, lần đọc sau cùng mỗi ngày (đối chiếu chạy song song). */
  botListedSince(from: string) {
    return this.db.query<{ market_id: string; d: string; mid: number }>(`select s.market_id, r.src_date::text as d, (array_agg((r.buy + r.sell) / 2 order by r.at desc))[1] as mid
    from bot_result r join source s on s.id = r.source_id where s.kind = 'listed' and r.status in ('ok', 'stale') and r.src_date >= $1 group by s.market_id, r.src_date`, [from]);
  }
  async purge(days: number) {
    await this.db.query(`delete from bot_result where at < now() - ($1 || ' days')::interval`, [String(days)]);
    await this.db.query(`delete from bot_run where started_at < now() - ($1 || ' days')::interval`, [String(days)]);
  }
}
