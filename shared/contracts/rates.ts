// Tỷ giá: dạng dữ liệu máy chủ trả cho giao diện (bootstrap, rates/history, rates/today).
import type { RateFlag, RateKind } from './catalog.js';

/** Một ngày có số: [ngày YYYY-MM-DD, mua, bán, trung bình, cờ, nguồn]. Dạng mảng để gói bootstrap nhỏ. */
export type RateTuple = [d: string, buy: number | null, sell: number | null, mid: number, flag: RateFlag, source: string];
export type GroupedRates = Record<string, { listed: RateTuple[]; free: RateTuple[] }>;

/** GET rates/history: phần lịch sử cũ hơn khoảng tải ban đầu. */
export interface RatesHistory { from: string; to: string; rates: GroupedRates }

/** Trạng thái một ô bảng điện (nhãn nghiệp vụ do giao diện đặt). */
export type BoardStatus = 'ok' | 'manual' | 'held' | 'pending' | 'missing' | 'noquote' | 'wait_manual';
export interface BoardQuote { d: string; buy: number | null; sell: number | null; mid: number; flag?: RateFlag; source: string; src_time?: string | null; updated_at?: string }
export interface BoardTick { at: string; buy: number | null; sell: number | null; mid: number }
export interface BoardCell { status: BoardStatus; cur: BoardQuote | null; ref: BoardQuote | null; ticks: BoardTick[]; source: string | null; runAt: string | null }
export interface BoardMarket {
  id: string;
  localDate: string;
  day: string;
  workday: boolean;
  sessions: { time: string; at: string }[];
  listed?: BoardCell;
  free?: BoardCell;
}
/** GET rates/today. */
export interface RatesToday { now: string; lastRun: string | null; refreshMinutes: number; markets: BoardMarket[] }
export type { RateKind };
