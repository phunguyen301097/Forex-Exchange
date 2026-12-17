// Quy tắc nghiệp vụ của tỷ giá: số nào thắng khi bot và người cùng ghi, khoảng dữ liệu tải ban đầu, sự kiện miền.
import type { RateFlag, RateKind } from '../../../../shared/contracts/catalog.js';
import type { SystemParams } from '../../../../shared/contracts/settings.js';
import type { GroupedRates } from '../../../../shared/contracts/rates.js';
export type { RateTuple, GroupedRates } from '../../../../shared/contracts/rates.js';

export interface RateKey { market_id: string; kind: RateKind; d: string }
export interface Quote { buy: number; sell: number; mid: number }

/** Dòng số đang có, đủ để quyết định số bot vừa đọc có lên bảng điện không. */
export interface CurrentRate {
  flag: RateFlag; mid: number;
  /** Số bot đọc gần nhất cho dòng này (kể cả khi không lên bảng điện); null: bot chưa đọc được. */
  bot_mid: number | null; bot_src_time: string | null;
  /** Lúc chuyên viên nhập tay, theo giờ địa phương của nguồn (ngày, giờ:phút). */
  manualAt?: { d: string; hm: string } | null;
}
export interface BotRead { d: string; mid: number; srcTime: string | null }

export type BotDecision = 'write' | 'replaceManual' | 'keep';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const sameMid = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));

/** Số mới nhất thắng (victor chốt 16/12/2026):
 *  - chưa có số, đang là số bot hoặc số giữ ngày trước: bot ghi;
 *  - số lịch sử: không bao giờ đè;
 *  - số nhập tay: bot chỉ thay khi nguồn đã ra số mới sau lúc nhập, để không đè số chuyên viên vừa sửa bằng đúng số sai cũ:
 *      nguồn có giờ công bố: giờ công bố (cùng ngày số) sau lúc nhập;
 *      nguồn không có giờ: số bot khác số bot đọc trước đó (chưa đọc lần nào thì coi là số mới). */
export function botDecision(cur: CurrentRate | null, r: BotRead): BotDecision {
  // số giữ ngày trước (held) chỉ là số tạm: bot đọc được thì thay
  if (!cur || cur.flag === 'auto' || cur.flag === 'held') return 'write';
  if (cur.flag === 'history') return 'keep';
  if (r.srcTime && HHMM.test(r.srcTime) && cur.manualAt) {
    if (r.d !== cur.manualAt.d) return r.d > cur.manualAt.d ? 'replaceManual' : 'keep';
    return r.srcTime > cur.manualAt.hm ? 'replaceManual' : 'keep';
  }
  return cur.bot_mid == null || !sameMid(cur.bot_mid, r.mid) ? 'replaceManual' : 'keep';
}

/** Số nhập tay lệch quá 20% so với ngày có số liền trước thì phải xác nhận lại. */
export const MANUAL_CONFIRM_RATIO = 0.2;
export const deviation = (mid: number, prevMid: number) => Math.abs(mid / prevMid - 1);

/** Mốc dữ liệu: start = đầu khoảng lịch sử (historyYears), bootFrom = đầu khoảng tải ngay khi mở (bootYears gần nhất). */
export function windows(params: Pick<SystemParams, 'historyYears' | 'bootYears'>, today: string) {
  const y = Number(today.slice(0, 4)), hy = params.historyYears, by = Math.min(params.bootYears || hy, hy);
  return { start: `${y - hy + 1}-01-01`, bootFrom: `${y - by + 1}-01-01` };
}

export function groupRates(rows: { market_id: string; kind: RateKind; d: string; buy: number | null; sell: number | null; mid: number; flag: RateFlag; source: string }[]): GroupedRates {
  const R: GroupedRates = {};
  for (const r of rows) (R[r.market_id] ||= { listed: [], free: [] })[r.kind].push([r.d, r.buy, r.sell, r.mid, r.flag, r.source]);
  return R;
}

/** Nến trong ngày: chỉ ghi khi số lên bảng điện đổi so với lần ghi gần nhất. */
export const tickChanged = (last: { mid: number } | null, q: Quote) => !last || Math.abs(last.mid - q.mid) > 1e-12;
