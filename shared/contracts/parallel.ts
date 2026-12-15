// Đối chiếu chạy song song (ĐX2): GET parallel.

/** Một ô (thị trường × ngày): k khớp, x lệch, m thiếu số, off ngày nghỉ. */
export type ParallelCell =
  | { s: 'off' }
  | { s: 'm'; bot: number | null; man: number | null }
  | { s: 'k' | 'x'; bot: number; man: number; dev: number };

export interface ParallelView {
  from: string | null;
  days: string[];
  cells: Record<string, ParallelCell[]>;
  /** ngưỡng lệch tối đa (%) để coi là khớp */
  match: number;
}
