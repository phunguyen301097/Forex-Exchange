// Đọc file "Input tỷ giá" của P.ĐTTC: mỗi sheet một thị trường, cột Ngày | Tháng | Năm | mua | bán | trung bình (| giá tự do).
// Thứ tự dòng không quan trọng: máy chủ lưu theo (thị trường, loại giá, ngày), nạp lại file đã bổ sung thì chỉ cập nhật ngày có trong file.
// Ngày cuối tuần chỉ giữ khi số khác ngày liền trước (file Input chép lại số thứ Sáu cho thứ Bảy, Chủ nhật).
// Thuần TypeScript (không cần trình duyệt) để kiểm thử được bằng node.
type SheetValue = string | number | null;
/** Ô ngày: số seri Excel, yyyy-mm-dd hoặc dd/mm/yyyy. */
const toYmd = (v: unknown): string => {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
};

export interface InputMarket { id: string; name: string; aliases?: string; has_free?: boolean; cur?: string }
export type LongRow = [market: string, kind: 'listed' | 'free', d: string, buy: number | null, sell: number | null, mid: number | null];
export interface SheetPlan { sheet: string; market: string | null; rows: LongRow[]; from: string | null; to: string | null; weekendSkipped: number; free: number; bad: number; note?: string }

/** Bỏ dấu, chữ thường, chỉ giữ chữ và số: "CH Dominica" → "chdominica". */
export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Tìm thị trường theo tên sheet: khớp mã, tên, mã tiền hoặc một tên khác (aliases). */
export function matchMarket(sheet: string, markets: InputMarket[]): string | null {
  const k = norm(sheet);
  if (!k) return null;
  for (const m of markets) {
    const names = [m.id, m.name, m.cur || '', ...(m.aliases || '').split(',')].map(x => norm(x)).filter(Boolean);
    if (names.includes(k)) return m.id;
  }
  // tên sheet chứa tên thị trường (vd "Tỷ giá Lào") hoặc ngược lại
  for (const m of markets) { const n = norm(m.name); if (n.length >= 3 && (k.includes(n) || n.includes(k))) return m.id; }
  return null;
}

const num = (v: SheetValue | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const ymdOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const isWeekend = (d: string) => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6; };

interface Cols { day?: number; month?: number; year?: number; date?: number; buy?: number; sell?: number; mid?: number; free?: number }
/** Tìm dòng tiêu đề trong 15 dòng đầu và vị trí từng cột theo chữ trong tiêu đề. */
export function findHeader(rows: SheetValue[][]): { at: number; c: Cols } | null {
  for (let i = 0; i < Math.min(15, rows.length); i++) {
    const h = rows[i].map(x => norm(String(x ?? '')));
    const c: Cols = {};
    h.forEach((x, j) => {
      if (!x) return;
      if (x === 'ngay' || x === 'day') c.day ??= j;
      else if (x === 'thang' || x === 'month') c.month ??= j;
      else if (x === 'nam' || x === 'year') c.year ??= j;
      else if (/^ngay|date/.test(x) && c.date == null && !/thang|nam/.test(x)) c.date = j;
      else if (/tudo|free/.test(x)) c.free ??= j;
      // "trung bình (Bản địa/USD)" có chữ "ban" nên xét trung bình trước mua, bán
      else if (/trungbinh|^tb|mid|average/.test(x)) c.mid ??= j;
      else if (/mua|buy/.test(x)) c.buy ??= j;
      else if (/ban|sell/.test(x)) c.sell ??= j;
    });
    const hasDate = (c.day != null && c.month != null && c.year != null) || c.date != null;
    if (hasDate && (c.buy != null || c.sell != null || c.mid != null)) return { at: i, c };
  }
  return null;
}

/** Một sheet → các dòng dạng dài cho POST admin/history/import. */
export function sheetRows(sheet: string, rows: SheetValue[][], market: string | null, hasFree: boolean, opts: { from?: string | null; today: string }): SheetPlan {
  const plan: SheetPlan = { sheet, market, rows: [], from: null, to: null, weekendSkipped: 0, free: 0, bad: 0 };
  const hd = findHeader(rows);
  if (!hd) { plan.note = 'Không thấy dòng tiêu đề Ngày, Tháng, Năm, mua, bán'; return plan; }
  if (!market) { plan.note = 'Chưa khớp thị trường'; }
  const { c } = hd;
  const last: Record<string, string> = {};
  const recs: { d: string; buy: number | null; sell: number | null; mid: number | null; free: number | null }[] = [];
  for (const r of rows.slice(hd.at + 1)) {
    let d = '';
    if (c.date != null) d = toYmd(r[c.date]);
    else { const y = Number(r[c.year!]), m = Number(r[c.month!]), dd = Number(r[c.day!]); if (y > 1900 && m >= 1 && m <= 12 && dd >= 1 && dd <= 31) d = ymdOf(y, m, dd); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const buy = c.buy != null ? num(r[c.buy]) : null, sell = c.sell != null ? num(r[c.sell]) : null;
    let mid = c.mid != null ? num(r[c.mid]) : null;
    if (mid == null && buy != null && sell != null) mid = (buy + sell) / 2;
    const free = c.free != null ? num(r[c.free]) : null;
    if (mid == null && free == null) { if (r.some((x, j) => j > 2 && x !== '' && x != null)) plan.bad++; continue; }
    recs.push({ d, buy, sell, mid, free });
  }
  recs.sort((a, b) => a.d.localeCompare(b.d));
  for (const x of recs) {
    if (x.d > opts.today || (opts.from && x.d < opts.from)) continue;
    for (const [kind, q] of [['listed', x.mid == null ? null : [x.buy, x.sell, x.mid]], ['free', x.free == null ? null : [x.free, x.free, x.free]]] as const) {
      if (!q) continue;
      if (kind === 'free' && !hasFree) continue;
      const key = kind + '|' + q.join('|');
      if (isWeekend(x.d) && last[kind] === key) { plan.weekendSkipped++; continue; }
      last[kind] = key;
      if (market) plan.rows.push([market, kind, x.d, q[0], q[1], q[2]]);
      if (kind === 'free') plan.free++;
      plan.from = plan.from && plan.from < x.d ? plan.from : x.d;
      plan.to = plan.to && plan.to > x.d ? plan.to : x.d;
    }
  }
  return plan;
}

/** File có phải mẫu nạp dạng dài của hệ thống (sheet "Dữ liệu", cột Mã thị trường) không. */
export const isLongTemplate = (sheets: { name: string; rows: SheetValue[][] }[]) =>
  sheets.length > 0 && /^ma\s*thi\s*truong|mathitruong/.test(norm(String(sheets[0].rows[0]?.[0] ?? '')));
