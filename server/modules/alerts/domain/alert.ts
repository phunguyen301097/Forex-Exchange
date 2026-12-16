// Quy tắc cảnh báo (TN09): thiếu số, biến động lớn. Mỗi thị trường, loại, ngày chỉ một cảnh báo.
import { KIND_LABEL, type RateKind } from '../../../../shared/contracts/catalog.js';

export type AlertKind = 'missing' | 'free_missing' | 'jump' | 'free_jump';
export interface NewAlert { market_id: string; kind: AlertKind; d: string; level: 'warning' | 'error'; title: string; detail?: string | null; action?: string | null }

export const missingKind = (kind: RateKind): AlertKind => (kind === 'free' ? 'free_missing' : 'missing');

/** Biến động lớn: số mới lệch so với ngày có số liền trước từ ngưỡng thr.day (%) trở lên thì mở cảnh báo. */
export function jumpAlert(e: { key: { market_id: string; kind: RateKind; d: string }; quote: { mid: number }; prev: { mid: number } | null; marketName: string; sourceName: string }, thrDay: number): NewAlert | null {
  const { key, quote, prev } = e;
  if (!prev || !(prev.mid > 0)) return null;
  const ch = (quote.mid / prev.mid - 1) * 100;
  if (Math.abs(ch) < thrDay) return null;
  const p = Math.abs(ch).toFixed(2).replace('.', ',');
  return {
    market_id: key.market_id, kind: key.kind === 'free' ? 'free_jump' : 'jump', d: key.d, level: 'warning',
    title: `${e.marketName} ${ch > 0 ? 'tăng' : 'giảm'} ${p}% so với ngày trước (${KIND_LABEL[key.kind]})`,
    detail: `Vượt ngưỡng biến động ${thrDay}% một ngày. Kiểm tra lại trên trang ${e.sourceName}.`, action: 'Xem biểu đồ',
  };
}
