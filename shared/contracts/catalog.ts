// Danh mục dùng chung máy chủ và giao diện: thị trường, nguồn, ngày nghỉ, loại giá.
export type RateKind = 'listed' | 'free';
export const KIND_LABEL: Record<RateKind, string> = { listed: 'tỷ giá niêm yết', free: 'giá tự do' };
export const kindsOf = (m: { has_free: boolean }): RateKind[] => (m.has_free ? ['listed', 'free'] : ['listed']);
/** auto: bot đọc; manual: chuyên viên nhập tay (bot không ghi đè); history: nạp lịch sử hoặc dữ liệu mẫu. */
export type RateFlag = 'auto' | 'manual' | 'history';

export interface Market {
  id: string;
  ord: number;
  name: string;
  cur: string;
  dec: number;
  tz: string;
  i: number;
  pi: number;
  intra: boolean;
  intra_note: string | null;
  has_free: boolean;
  rule: string | null;
}

export interface Source {
  id: string;
  market_id: string;
  kind: RateKind;
  name: string;
  url: string;
  lvl: string;
  rule: string | null;
  run_at: string;
  /** Giờ chạy lần 2 trong ngày (giờ địa phương của nguồn), không bắt buộc. */
  run_at2?: string | null;
  lag: number;
  retry: number;
  gap: number;
  fallback: string;
  enabled: boolean;
  reader: string;
  manual: boolean;
}

export interface HolidayRow { id: number; md: string | null; d: string | null; markets: string[]; note: string }
