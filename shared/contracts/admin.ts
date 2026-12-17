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
export interface ImportRow {
  id: number; at: string; user_name: string; file: string | null; rows: number; ok: number; note: string | null;
  /** overwrite: ghi đè số lịch sử cùng ngày; fill: chỉ điền ngày còn trống */
  mode: 'overwrite' | 'fill'; undone_at: string | null; undone_by: string | null; undo_note: string | null;
  /** số dòng đang còn mang mã lần nạp này */
  live: number;
}
/** Chi tiết một lần nạp (GET admin/data/batches/:id). */
export interface BatchDetail extends ImportRow {
  source: string | null; errors: { line: number; error: string }[]; edited: number; overwrote: number;
  markets: { market_id: string; kind: RateKind; n: number; d0: string; d1: string }[];
}

/** Quản lý dữ liệu tỷ giá (GET admin/data/rates). flags: jump (lệch quá ngưỡng ngày so với ngày có số liền trước),
 *  buySell (mua cao hơn bán), weekend, holiday. */
export type RateRowFlag = 'jump' | 'buySell' | 'weekend' | 'holiday';
export interface DataRateRow {
  market_id: string; kind: RateKind; d: string; buy: number | null; sell: number | null; mid: number; prev_mid: number | null;
  flag: 'auto' | 'manual' | 'history' | 'held'; source: string | null; src_time: string | null; batch_id: number | null; batch_file: string | null;
  updated_at: string; updated_by_name: string | null; flags: RateRowFlag[];
}
export interface DataRatePage { rows: DataRateRow[]; total: number; page: number; size: number; jumpPct: number }
export interface RateChange {
  at: string; who: string; action: 'edit' | 'add' | 'delete' | 'restore' | 'scale' | 'undo' | 'manual';
  old: Record<string, number | string | null> | null; new: Record<string, number | string | null> | null; reason: string;
  count: number | null; d_from: string | null; d_to: string | null; batch_id: number | null;
}
export interface RowHistory { row: (DataRateRow & { bot_mid: number | null }) | null; changes: RateChange[] }
export interface TrashRow {
  id: number; market_id: string; kind: RateKind; d: string; buy: number | null; sell: number | null; mid: number; flag: string; source: string | null;
  batch_id: number | null; deleted_at: string; deleted_by_name: string; reason: string; purge_at: string;
}
export interface TrashPage { rows: TrashRow[]; total: number; page: number; size: number; trashDays: number }
export interface HistoryOverview { coverage: CoverageRow[]; imports: ImportRow[]; sampleAllowed: boolean }
