// Danh mục dùng chung máy chủ và giao diện: thị trường, nguồn, ngày nghỉ, loại giá.
export type RateKind = 'listed' | 'free';
export const KIND_LABEL: Record<RateKind, string> = { listed: 'tỷ giá niêm yết', free: 'giá tự do' };
export const kindsOf = (m: { has_free: boolean }): RateKind[] => (m.has_free ? ['listed', 'free'] : ['listed']);
/** auto: bot đọc; manual: chuyên viên nhập tay (bot không ghi đè); history: nạp lịch sử hoặc dữ liệu mẫu;
 *  held: giữ số ngày gần nhất khi đóng cảnh báo hoặc quá hạn nhập bù (bot hoặc chuyên viên thay khi có số). */
export type RateFlag = 'auto' | 'manual' | 'history' | 'held';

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
  /** Tên khác (sheet file Input, file kế hoạch, mã tiền), cách nhau bằng dấu phẩy. */
  aliases?: string;
  /** false: đã xoá khỏi danh mục (chỉ thấy ở Quản trị › Thị trường để khôi phục). */
  active?: boolean;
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
  /** Tham số riêng của bộ đọc (dòng, cột, hệ số…), xem shared/contracts/readers.ts. */
  opts?: Record<string, string | number | null>;
  /** Hạn nhập bù (giờ địa phương HH:MM): quá hạn mà chưa có số thì giữ số ngày gần nhất. */
  deadline?: string;
}

export interface HolidayRow { id: number; md: string | null; d: string | null; markets: string[]; note: string }
