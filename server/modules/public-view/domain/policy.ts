// Quy tắc thuần của chế độ xem không cần đăng nhập: từ dữ liệu nội bộ chỉ giữ phần được xem công khai.
// Không I/O. Mọi API public/* đi qua các hàm ở đây trước khi trả về.
import type { GroupedRates, BoardCell, BoardMarket, BoardStatus, RatesToday } from '../../../../shared/contracts/rates.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { SystemParams } from '../../../../shared/contracts/settings.js';
import type { PublicGroupedRates, PublicParams, PublicBoardStatus, PublicRatesToday } from '../../../../shared/contracts/public.js';

export type PublicViewParams = SystemParams['publicView'];

/** Số nhập tay hiện như số đã cập nhật; "chờ chuyên viên nhập" hiện như "chờ công bố". */
export const publicStatus = (s: BoardStatus): PublicBoardStatus => (s === 'manual' ? 'ok' : s === 'wait_manual' ? 'pending' : s);

/** Một ô bảng điện: chỉ số và giờ cập nhật; bỏ cờ, tên nguồn, giờ nguồn, giờ bot đọc. */
export function publicCell(c: BoardCell): BoardCell {
  const q = (x: BoardCell['cur']) => (x ? { d: x.d, buy: x.buy, sell: x.sell, mid: x.mid, source: '', ...(x.updated_at ? { updated_at: x.updated_at } : {}) } : null);
  return { status: publicStatus(c.status), cur: q(c.cur), ref: q(c.ref), ticks: (c.ticks || []).map(t => ({ at: t.at, buy: t.buy, sell: t.sell, mid: t.mid })), source: null, runAt: null };
}

export function publicBoard(t: RatesToday, pv: PublicViewParams): PublicRatesToday {
  return {
    now: t.now, lastRun: null, refreshMinutes: t.refreshMinutes,
    markets: t.markets.map((m): BoardMarket => ({
      id: m.id, localDate: m.localDate, day: m.day, workday: m.workday, sessions: m.sessions,
      ...(m.listed ? { listed: publicCell(m.listed) } : {}),
      ...(m.free && pv.showFree ? { free: publicCell(m.free) } : {}),
    })),
  };
}

/** Chuỗi theo ngày: bỏ cờ và nguồn; giá tự do chỉ khi tham số cho xem. */
export function publicRates(g: GroupedRates, pv: PublicViewParams): PublicGroupedRates {
  const out: PublicGroupedRates = {};
  for (const [id, x] of Object.entries(g)) out[id] = {
    listed: x.listed.map(([d, b, s, m]) => [d, b, s, m]),
    free: pv.showFree ? x.free.map(([d, b, s, m]) => [d, b, s, m]) : [],
  };
  return out;
}

/** Danh mục thị trường: không có giá tự do khi tham số không cho xem. */
export const publicMarkets = (ms: Market[], pv: PublicViewParams): Market[] => ms.map(m => ({ ...m, has_free: m.has_free && pv.showFree }));

export const publicParams = (p: SystemParams): PublicParams =>
  ({ sessions: p.sessions, p2pSnapshot: p.p2pSnapshot, liveRefreshMinutes: p.liveRefreshMinutes, historyYears: p.historyYears, bootYears: p.bootYears });
