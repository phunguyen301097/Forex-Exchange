// Quy tắc lịch đọc của bot tỷ giá (thuần, không cần CSDL).
import { cleanOpts } from '../../../../shared/contracts/readers.js';
import { hmToMin } from '../../../kernel/time.js';
import { KIND_LABEL, type RateKind } from '../../../../shared/contracts/catalog.js';
import type { RateMissing } from './events.js';

/** Kết quả đọc có số (ok: số hôm nay; stale: số ngày trước còn hiệu lực). */
export const HAS_NUM = new Set(['ok', 'stale']);

/** Lần chạy thứ 2 đến hạn khi: dòng hôm nay là số bot, đã qua giờ run_at2, và chưa có lượt thử nào kể từ run_at2.
 *  hm: phút trong ngày theo giờ nguồn; minsSinceTry: số phút từ lượt thử gần nhất của nguồn (null nếu chưa thử). */
export function secondRunDue(runAt2: string | null | undefined, hm: number, minsSinceTry: number | null, have: string | null): boolean {
  if (have !== 'auto' || !runAt2) return false;
  const t2 = hmToMin(runAt2);
  if (hm < t2) return false;
  return minsSinceTry == null || minsSinceTry > hm - t2;
}

type Src = { market_id: string; kind: RateKind; market_name: string; name: string };
/** Nguồn nhập tay: đến giờ nhắc mà chưa có số. */
export const remindMissing = (s: Src, d: string, remind: string): RateMissing => ({
  type: 'RateMissing', market_id: s.market_id, kind: s.kind, d, level: 'warning',
  title: `Chưa có ${KIND_LABEL[s.kind]} ${s.market_name} hôm nay`, detail: `Đến giờ nhắc ${remind} vẫn chưa nhập.`, action: 'Nhập tay',
});
/** Bot hết số lần thử mà chưa có số: chuyên viên nhập bù. Lý do kỹ thuật chỉ ở bot_result (khu Quản trị). */
export const botGaveUp = (s: Src, d: string, tries: number): RateMissing => ({
  type: 'RateMissing', market_id: s.market_id, kind: s.kind, d, level: 'error',
  title: `Chưa có ${KIND_LABEL[s.kind]} ${s.market_name} hôm nay`,
  detail: `Hệ thống chưa nhận được số từ ${s.name} sau ${tries} lần thử. Chuyên viên nhập bù để có số hôm nay; bộ phận kỹ thuật đã được báo.`,
  action: s.kind === 'free' ? 'Nhập tay' : 'Nhập bù',
});

/** Sửa cấu hình nguồn: gộp phần gửi lên với cấu hình hiện có (khoá không gửi thì giữ nguyên). */
export function mergeSourcePatch<S extends { reader?: string; name: string; lvl: string; rule: string | null; run_at: string; run_at2?: string | null; lag: number; retry: number; gap: number; fallback: string; enabled: boolean; deadline?: string; opts?: Record<string, unknown> | null }>(
  s: S, p: { name?: string; lvl?: string; rule?: string; run_at?: string; run_at2?: string | null; lag?: number; retry?: number; gap?: number; fallback?: string; enabled?: boolean; deadline?: string; opts?: Record<string, unknown> },
) {
  return {
    deadline: p.deadline ?? s.deadline ?? '17:30',
    opts: cleanOpts(s.reader || 'manual', p.opts === undefined ? (s.opts || {}) : { ...(s.opts || {}), ...p.opts }) as Record<string, string | number | null>,
    name: p.name || s.name, lvl: p.lvl ?? s.lvl, rule: p.rule ?? s.rule, run_at: p.run_at ?? s.run_at,
    run_at2: p.run_at2 === undefined ? (s.run_at2 ?? null) : p.run_at2,
    lag: p.lag ?? s.lag, retry: p.retry ?? s.retry, gap: p.gap ?? s.gap, fallback: p.fallback ?? s.fallback, enabled: p.enabled ?? s.enabled,
  };
}
