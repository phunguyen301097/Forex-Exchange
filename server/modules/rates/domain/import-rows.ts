// Quy tắc kiểm tra từng dòng khi nạp dữ liệu lịch sử (thuần, không cần CSDL): dòng lỗi ghi số dòng và lý do.
import type { Market } from '../../../../shared/contracts/catalog.js';
import { YMD } from '../../../../shared/contracts/schema-kit.js';

/** Một dòng hợp lệ: [thị trường, loại, ngày, mua, bán, trung bình]. */
export type BulkRow = [market_id: string, kind: string, d: string, buy: number | null, sell: number | null, mid: number];

/** rows: các cột [mã thị trường, loại, ngày, mua, bán, trung bình]; today(tz): ngày hôm nay theo giờ nước sở tại. */
export function checkImportRows(rows: unknown[][], markets: Map<string, Market>, today: (tz: string) => string) {
    const errors: { line: number; error: string }[] = [], good: BulkRow[] = [];
    rows.forEach((r: any[], k) => {
      const [mk, kind0, d, b, s, md] = r;
      const m = markets.get(String(mk || '').trim().toLowerCase()), kind = kind0 === 'free' || kind0 === 'tự do' ? 'free' : 'listed';
      const line = k + 2;
      if (!m) return errors.push({ line, error: 'Mã thị trường không đúng' });
      if (kind === 'free' && !m.has_free) return errors.push({ line, error: 'Thị trường này không theo dõi giá tự do' });
      if (!YMD.test(String(d || ''))) return errors.push({ line, error: 'Ngày không đúng dạng YYYY-MM-DD' });
      if (d > today(m.tz)) return errors.push({ line, error: 'Ngày trong tương lai' });
      const buy = b === '' || b == null ? null : Number(b), sell = s === '' || s == null ? null : Number(s);
      let mid = md === '' || md == null ? null : Number(md);
      if (mid == null && buy! > 0 && sell! > 0) mid = (buy! + sell!) / 2;
      if (!(mid! > 0) || (buy != null && !(buy > 0)) || (sell != null && !(sell > 0))) return errors.push({ line, error: 'Số không hợp lệ' });
      good.push([m.id, kind, d, buy, sell, mid!]);
    });
  return { errors, good };
}
