// Chế độ xem không cần đăng nhập (GET public/*): chỉ dữ liệu Bảng điện và Biểu đồ.
// Không có: cờ nhập tay, nguồn từng ngày, người nhập, cảnh báo, kế hoạch, dự báo, ngưỡng, tham số nội bộ.
import type { HolidayRow, Market } from './catalog.js';
import type { BoardMarket, BoardStatus } from './rates.js';
import type { SystemParams } from './settings.js';

/** Một ngày có số: [ngày, mua, bán, trung bình]. Không kèm cờ và nguồn. */
export type PublicRateTuple = [d: string, buy: number | null, sell: number | null, mid: number];
export type PublicGroupedRates = Record<string, { listed: PublicRateTuple[]; free: PublicRateTuple[] }>;

/** Trạng thái ô bảng điện khi xem công khai: không phân biệt số bot đọc hay chuyên viên nhập. */
export type PublicBoardStatus = Exclude<BoardStatus, 'manual' | 'wait_manual'>;

/** Tham số giao diện cần để vẽ Bảng điện và Biểu đồ. */
export type PublicParams = Pick<SystemParams, 'sessions' | 'p2pSnapshot' | 'liveRefreshMinutes' | 'historyYears' | 'bootYears'>;

/** GET public/bootstrap. */
export interface PublicBootstrap {
  env: string;
  serverNow: string;
  today: string;
  start: string;
  loaded: { from: string; hasOlder: boolean };
  params: PublicParams;
  /** has_free = false khi tham số không cho xem giá tự do */
  markets: Market[];
  holidays: HolidayRow[];
  rates: PublicGroupedRates;
  ohlc: Record<string, Record<string, number[]>>;
}
/** GET public/rates/today: cùng dạng rates/today, ô không có cờ, nguồn, giờ nguồn. */
export interface PublicRatesToday { now: string; lastRun: string | null; refreshMinutes: number; markets: BoardMarket[] }
/** GET public/rates/history. */
export interface PublicRatesHistory { from: string; to: string; rates: PublicGroupedRates }

/** GET admin/public-view/stats: lượt xem ẩn danh theo ngày (giờ Việt Nam). */
export interface PublicViewDay { d: string; opens: number; visitors: number; calls: number; limited: number }
export interface PublicViewStats { days: PublicViewDay[] }
