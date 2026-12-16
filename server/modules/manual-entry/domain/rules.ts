// Quy tắc nghiệp vụ nhập tay và đối chiếu chạy song song (thuần, không cần CSDL).
import { deviation, MANUAL_CONFIRM_RATIO } from '../../rates/index.js';
import type { ParallelCell } from '../../../../shared/contracts/parallel.js';

/** Số mới lệch quá ngưỡng so với ngày có số liền trước thì phải xác nhận lại; trả câu hỏi xác nhận hoặc null. */
export function confirmQuestion(mid: number, prevMid: number | null | undefined): string | null {
  if (!prevMid || deviation(mid, prevMid) <= MANUAL_CONFIRM_RATIO) return null;
  return `Số mới lệch ${(deviation(mid, prevMid) * 100).toFixed(1).replace('.', ',')}% so với ngày có số liền trước. Kiểm tra lại, nếu đúng thì xác nhận để lưu.`;
}

/** Ô đối chiếu một ngày: ngày nghỉ, thiếu một bên, khớp (lệch ≤ ngưỡng match %) hoặc lệch. */
export function parallelCell(workday: boolean, bot: number | undefined, man: number | undefined, match: number): ParallelCell {
  if (!workday) return { s: 'off' };
  if (bot == null || man == null) return { s: 'm', bot: bot ?? null, man: man ?? null };
  const dev = Math.abs(bot / man - 1) * 100;
  return { s: dev <= match ? 'k' : 'x', bot, man, dev };
}
