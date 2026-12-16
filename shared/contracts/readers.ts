// Tham số riêng của từng bộ đọc tỷ giá: sửa ở Quản trị › Nguồn, lưu ở cột source.opts. Dùng chung cho máy chủ và giao diện.
// Không viết cứng dòng, cột hay hệ số trong bộ đọc: bộ đọc lấy giá trị ở đây, thiếu thì dùng mặc định.

export interface ReaderOpt {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number';
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  def: string | number | null;
  help?: string;
}

/** Hệ số mua bán: áp cho mọi bộ đọc (số đọc được × hệ số %). Myanmar dùng 99,7% và 100,3% quanh giá CBM. */
export const FACTOR_OPTS: ReaderOpt[] = [
  { key: 'buyPct', label: 'Hệ số giá mua', type: 'number', min: 50, max: 150, step: 0.01, suffix: '%', def: 100, help: 'Giá mua = số đọc được × hệ số. 100% là giữ nguyên.' },
  { key: 'sellPct', label: 'Hệ số giá bán', type: 'number', min: 50, max: 150, step: 0.01, suffix: '%', def: 100, help: 'Giá bán = số đọc được × hệ số. 100% là giữ nguyên.' },
];

export const READER_OPTS: Record<string, ReaderOpt[]> = {
  bcel: [
    { key: 'row', label: 'Dòng USD theo mệnh giá', type: 'select', options: ['50-100', '1-20'], def: '50-100', help: 'Trang BCEL có 2 dòng USD theo mệnh giá tờ tiền.' },
    { key: 'buyCol', label: 'Cột giá mua', type: 'select', options: ['BILL', 'NOTE', 'EFT'], def: 'BILL', help: 'Giá bán luôn lấy cột Sell Rates.' },
  ],
  binance: [
    { key: 'rows', label: 'Số quảng cáo lấy trung vị', type: 'number', min: 1, max: 20, step: 1, def: 10 },
    { key: 'payMethod', label: 'Phương thức thanh toán', type: 'text', def: null, help: 'Để trống là mọi phương thức. Ghi mã phương thức Binance trả về, ví dụ BANK.' },
  ],
};

/** Tham số của một nguồn: tham số riêng của bộ đọc rồi đến hệ số mua bán. Nguồn nhập tay không có. */
export const optsOf = (reader: string): ReaderOpt[] => (reader === 'manual' ? [] : [...(READER_OPTS[reader] || []), ...FACTOR_OPTS]);

/** Gộp tham số đã lưu với mặc định; bỏ khoá lạ, ép kiểu, giữ trong khoảng cho phép. */
export function cleanOpts(reader: string, raw: unknown): Record<string, string | number | null> {
  const src = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const out: Record<string, string | number | null> = {};
  for (const o of optsOf(reader)) {
    const v = src[o.key];
    if (o.type === 'number') {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
      out[o.key] = isFinite(n) ? Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, n)) : o.def;
    } else if (o.type === 'select') out[o.key] = typeof v === 'string' && o.options!.includes(v) ? v : o.def;
    else out[o.key] = typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : o.def;
  }
  return out;
}
