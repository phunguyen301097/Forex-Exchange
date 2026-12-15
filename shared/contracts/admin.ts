// Khu Quản trị: dạng dữ liệu các API admin/* trả cho giao diện.
import type { Role } from './auth.js';
import type { RateFlag, RateKind, Source } from './catalog.js';

/** Một dòng tài khoản (GET admin/users). */
export interface UserRow {
  id: number; email: string; name: string; unit: string; role: Role; active: boolean; must_change: boolean;
  last_login: string | null; created_at: string; locked: boolean;
}

/** Nguồn tỷ giá kèm tên thị trường (GET admin/sources). */
export interface SourceRow extends Source { market_name: string; tz: string; updated_at?: string }

/** Kết quả đọc của bot cho một nguồn. status: ok | stale | blocked | format | browser | error. */
export type BotStatus = 'ok' | 'stale' | 'blocked' | 'format' | 'browser' | 'error';
export interface BotResultRow {
  id?: number; source_id: string; at: string; status: BotStatus; reason: string | null; http: number | null; ms: number | null;
  buy?: number | null; sell?: number | null; src_date?: string | null; src_time?: string | null; note: string | null; url: string | null; trigger?: string | null;
}
export interface BotRunRow { id: number; kind: 'rates' | 'news'; trigger: string; started_at: string; finished_at: string | null; summary: Record<string, unknown> | null }

/** Bảng điều khiển Quản trị (GET admin/overview). */
export interface AdminOverview {
  today: string;
  sources: SourceRow[];
  latest: BotResultRow[];
  runs: BotRunRow[];
  lastNews: string | null;
  dbBytes: number | null;
  counts: { rates: number; users: number; open_alerts: number; news: number };
  todayRates: { market_id: string; kind: RateKind; flag: RateFlag }[];
  health: { db: 'postgres' | 'pglite'; cronSecret: boolean; env: string; commit: string | null; branch: string | null; lastTick: string | null };
}

/** Bot tin tức (GET admin/bot/news). */
export interface NewsSourceRow { id: string; name: string; url?: string; m?: string; last: BotResultRow | null }
export interface NewsBotOverview { sources: NewsSourceRow[]; items: number; lastItemAt: string | null }

/** Nhật ký thao tác (GET admin/audit). */
export interface AuditRow { id: number; at: string; user_name: string; type: string; action: string; detail: unknown; ip: string | null }
export interface AuditPage { total: number; rows: AuditRow[]; users: string[] }

/** Dữ liệu lịch sử (GET admin/history). */
export interface CoverageRow {
  market_id: string; kind: RateKind; d0: string | null; d1: string | null; n: number; hist: number; auto: number; manual: number; miss365: number | null;
}
export interface ImportRow { id: number; at: string; user_name: string; file: string | null; rows: number; ok: number; note: string | null }
export interface HistoryOverview { coverage: CoverageRow[]; imports: ImportRow[]; sampleAllowed: boolean }
