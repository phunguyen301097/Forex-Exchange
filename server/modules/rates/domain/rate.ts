// Quy tắc nghiệp vụ của tỷ giá: số nào thắng khi bot và người cùng ghi, khoảng dữ liệu tải ban đầu, sự kiện miền.
import type { RateFlag, RateKind } from '../../../../shared/contracts/catalog.js';
import type { SystemParams } from '../../../../shared/contracts/settings.js';

export interface RateKey { market_id: string; kind: RateKind; d: string }
export interface Quote { buy: number; sell: number; mid: number }

/** Bot chỉ được ghi khi ngày đó chưa có số, hoặc số đang có cũng do bot ghi. Số nhập tay và số lịch sử luôn giữ nguyên. */
export const botMayWrite = (current: { flag: RateFlag } | null) => !current || current.flag === 'auto';

/** Số nhập tay lệch quá 20% so với ngày có số liền trước thì phải xác nhận lại. */
export const MANUAL_CONFIRM_RATIO = 0.2;
export const deviation = (mid: number, prevMid: number) => Math.abs(mid / prevMid - 1);

/** Mốc dữ liệu: start = đầu khoảng lịch sử (historyYears), bootFrom = đầu khoảng tải ngay khi mở (bootYears gần nhất). */
export function windows(params: Pick<SystemParams, 'historyYears' | 'bootYears'>, today: string) {
  const y = Number(today.slice(0, 4)), hy = params.historyYears, by = Math.min(params.bootYears || hy, hy);
  return { start: `${y - hy + 1}-01-01`, bootFrom: `${y - by + 1}-01-01` };
}

export type RateTuple = [d: string, buy: number | null, sell: number | null, mid: number, flag: RateFlag, source: string];
export type GroupedRates = Record<string, { listed: RateTuple[]; free: RateTuple[] }>;
export function groupRates(rows: { market_id: string; kind: RateKind; d: string; buy: number | null; sell: number | null; mid: number; flag: RateFlag; source: string }[]): GroupedRates {
  const R: GroupedRates = {};
  for (const r of rows) (R[r.market_id] ||= { listed: [], free: [] })[r.kind].push([r.d, r.buy, r.sell, r.mid, r.flag, r.source]);
  return R;
}

/* ---------- Sự kiện miền ---------- */
/** Bot vừa đọc được số của một nguồn (đã lưu nếu được phép). */
export interface RateRecorded {
  type: 'RateRecorded';
  key: RateKey;
  quote: Quote;
  marketName: string;
  sourceName: string;
  prev: { mid: number; d: string } | null;
}
/** Chuyên viên vừa nhập tay hoặc sửa số. */
export interface RateManuallyEdited {
  type: 'RateManuallyEdited';
  key: RateKey;
  quote: Quote;
  old: Quote | null;
  userId: number;
}
export type RateEvent = RateRecorded | RateManuallyEdited;
