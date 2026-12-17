// Dựng file Excel lịch sử tỷ giá theo đúng bố cục file "Input tỷ giá" của P.ĐTTC:
// mỗi thị trường một sheet, cột Ngày | Tháng | Năm | Tỷ giá mua | Tỷ giá bán | Tỷ giá trung bình (| Tỷ giá thị trường tự do).
// File xuất ra nạp lại được ở Quản trị › Dữ liệu lịch sử. Viết thuần (không dùng DOM) để kiểm thử được.
import type { GroupedRates, RateTuple } from '../../../shared/contracts/rates.ts';

type Style = 'b' | 'n0' | 'n1' | 'n2' | 'n3' | 'n4';
type XCell = string | number | null | { v: string | number | null; s?: Style };
export interface HistorySheet { name: string; rows: XCell[][]; widths: number[] }
export interface ExportMarket { id: string; name: string; cur: string; dec: number; hasFree: boolean }

const addDay = (ymd: string) => { const t = new Date(ymd + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

/** fillDays: có cả ngày không có số (cuối tuần, ngày lễ) lấy số ngày trước, như file Input; tắt thì chỉ ngày có số lưu. */
export function historySheets(markets: ExportMarket[], rates: GroupedRates, from: string, to: string, fillDays = true): HistorySheet[] {
  const out: HistorySheet[] = [];
  for (const m of markets) {
    const R = rates[m.id] || { listed: [], free: [] };
    const L = new Map(R.listed.map(r => [r[0], r])), F = new Map(R.free.map(r => [r[0], r]));
    const days = [...new Set([...L.keys(), ...(m.hasFree ? F.keys() : [])])].filter(d => d >= from && d <= to).sort();
    const n = ('n' + Math.min(4, m.dec)) as Style;
    const head = ['Ngày', 'Tháng', 'Năm', 'Tỷ giá mua', 'Tỷ giá bán', 'Tỷ giá trung bình', ...(m.hasFree ? ['Tỷ giá thị trường tự do'] : [])].map(v => ({ v, s: 'b' as const }));
    const rows: XCell[][] = [head];
    let last: RateTuple | null = null, lastF: RateTuple | null = null;
    // số ngay trước "from" để ngày đầu khoảng không bị trống khi rơi vào cuối tuần
    for (const r of R.listed) { if (r[0] < from) last = r; else break; }
    for (const r of R.free) { if (r[0] < from) lastF = r; else break; }
    const put = (d: string, r: RateTuple | null, f: RateTuple | null) => {
      const [y, mo, dd] = d.split('-').map(Number);
      rows.push([dd, mo, y, { v: r ? r[1] ?? r[3] : null, s: n }, { v: r ? r[2] ?? r[3] : null, s: n }, { v: r ? r[3] : null, s: n }, ...(m.hasFree ? [{ v: f ? f[3] : null, s: n }] : [])]);
    };
    if (fillDays && days.length) {
      const end = days[days.length - 1];
      for (let d = days[0]; d <= end; d = addDay(d)) {
        last = L.get(d) || last; lastF = F.get(d) || lastF;
        put(d, last, m.hasFree ? lastF : null);
      }
    } else for (const d of days) put(d, L.get(d) || null, F.get(d) || null);
    out.push({ name: m.name, rows, widths: [7, 7, 7, 14, 14, 16, ...(m.hasFree ? [20] : [])] });
  }
  return out;
}

/** Số dòng dữ liệu (không tính dòng tiêu đề) để báo cho người dùng. */
export const sheetRowCount = (sh: HistorySheet[]) => sh.reduce((a, s) => a + s.rows.length - 1, 0);
