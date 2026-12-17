// File kế hoạch theo mẫu "KH năm YYYY" của P.ĐTTC: mỗi đơn vị (vd "VTG HO (Việt Nam)") có nhiều phiên bản
// ("Ver 1_KH đầu năm 2027", "Ver 2_ Cập nhật Quý 2"…, tên tuỳ ý, thêm dòng thoải mái). Mỗi phiên bản có dòng tỷ giá trung bình
// (kèm "Mất giá cả năm" và "Tháng 12 năm trước"), rồi các dòng % tăng hàng tháng, % tăng lũy kế, Tỷ giá mua, Tỷ giá bán.
// Đọc: lấy trung bình, mua, bán từng tháng; % là số suy ra nên không đọc. Ghi: dựng lại đúng bố cục đó, % tính từ số.
// Thuần TypeScript (không cần trình duyệt) để kiểm thử được bằng node.
import { matchMarket, norm, type InputMarket } from '../admin/history/input-file.js';

type V = string | number | null;
type Style = 'b' | 'n0' | 'n1' | 'n2' | 'n3' | 'n4' | 'pct' | 'i';
type XCell = string | number | null | { v: string | number | null; s?: Style };

export interface PlanBlockVersion { name: string; base: number | null; vals: number[]; buy: number[] | null; sell: number[] | null }
export interface PlanBlock { sheet: string; label: string; market: string | null; year: number | null; versions: PlanBlockVersion[]; bad: string[] }

const num = (v: V | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const all12 = (xs: (number | null)[]) => (xs.length === 12 && xs.every(x => x != null) ? (xs as number[]) : null);

/** Tìm thị trường cho nhãn đơn vị: mã trước dấu ngoặc ("VTG HO"), tên trong ngoặc ("Việt Nam"), rồi cả nhãn. */
export function matchUnit(label: string, markets: InputMarket[]): string | null {
  const code = label.split('(')[0].trim(), inner = /\(([^)]*)\)/.exec(label)?.[1]?.trim() || '';
  return (code && matchMarket(code, markets)) || (inner && matchMarket(inner, markets)) || matchMarket(label, markets);
}

/** Đọc một sheet theo mẫu. Năm lấy từ tên sheet, không có thì từ tên phiên bản. */
export function parsePlanSheet(sheet: string, rows: V[][], markets: InputMarket[]): PlanBlock[] {
  let at = -1; const month: number[] = []; let baseCol: number | null = null;
  for (let i = 0; i < Math.min(20, rows.length) && at < 0; i++) {
    const h = rows[i].map(x => norm(String(x ?? '')));
    const ms = [...Array(12)].map((_, k) => h.indexOf('thang' + (k + 1)));
    if (ms.every(c => c >= 0)) { at = i; month.push(...ms); const b = h.findIndex(x => x.includes('namtruoc')); baseCol = b >= 0 ? b : null; }
  }
  if (at < 0) return [];
  const first = Math.min(...month, baseCol ?? Infinity);
  const pctCol = rows[at].findIndex(x => norm(String(x ?? '')).includes('matgia'));
  const labelCol = Math.max(0, (pctCol >= 0 ? Math.min(pctCol, first) : first) - 1), unitCol = labelCol - 1;
  const sheetYear = Number(/(\d{4})/.exec(sheet)?.[1]) || null;
  const out: PlanBlock[] = [];
  let blk: PlanBlock | null = null, ver: (PlanBlockVersion & { mid: (number | null)[] }) | null = null;
  const close = () => {
    if (!blk || !ver) return;
    const vals = all12(ver.mid) || (ver.buy && ver.sell ? ver.buy.map((b, k) => (b + (ver as { sell: number[] }).sell[k]) / 2) : null);
    if (vals) blk.versions.push({ name: ver.name, base: ver.base, vals, buy: ver.buy, sell: ver.sell });
    else if (ver.mid.some(x => x != null)) blk.bad.push(`${ver.name}: thiếu số ở một số tháng`);
    ver = null;
  };
  for (let i = at + 1; i < rows.length; i++) {
    const r = rows[i];
    const unit = unitCol >= 0 ? String(r[unitCol] ?? '').trim() : '';
    const lab = String(r[labelCol] ?? '').trim(), k = norm(lab);
    if (unit) { close(); blk = { sheet, label: unit, market: matchUnit(unit, markets), year: sheetYear, versions: [], bad: [] }; out.push(blk); }
    if (!blk || !lab) continue;
    const vals = month.map(c => num(r[c]));
    if (/tanghangthang|tangluyke|^tang|matgia/.test(k)) continue;
    if (/tygiamua|^mua/.test(k)) { if (ver) ver.buy = all12(vals); continue; }
    if (/tygiaban|^ban/.test(k)) { if (ver) ver.sell = all12(vals); continue; }
    // dòng còn lại là tên một phiên bản
    close();
    ver = { name: lab.replace(/\s+/g, ' ').slice(0, 120), base: baseCol != null ? num(r[baseCol]) : null, vals: [], buy: null, sell: null, mid: vals };
    if (!blk.year) blk.year = Number(/(20\d{2})/.exec(lab)?.[1]) || null;
  }
  close();
  return out.filter(b => b.versions.length || b.bad.length);
}

/** Ngày hiệu lực gợi ý: phiên bản đầu từ 1/1; phiên bản sau từ tháng đầu tiên có số khác phiên bản trước. */
export function suggestEff(year: number, prev: number[] | null, vals: number[]): string {
  if (!prev) return `${year}-01-01`;
  const k = vals.findIndex((x, i) => Math.abs(x - prev[i]) > 1e-9 * Math.max(1, Math.abs(x)));
  return `${year}-${String((k < 0 ? 0 : k) + 1).padStart(2, '0')}-01`;
}

/** Trung bình 12 tháng tăng đều từ tỷ giá tháng 12 năm trước để cả năm mất giá đúng yearPct (%). */
export const fromYearPct = (base: number, yearPct: number) => { const g = Math.pow(1 + yearPct / 100, 1 / 12); return [...Array(12)].map((_, k) => base * Math.pow(g, k + 1)); };
/** Giá mua, bán = trung bình trừ, cộng spreadPct (%) như mẫu của P.ĐTTC. */
export const buySell = (vals: number[], spreadPct: number) => ({ buy: vals.map(x => x * (1 - spreadPct / 100)), sell: vals.map(x => x * (1 + spreadPct / 100)) });

export interface PlanExportMarket { id: string; name: string; dec: number; unit: string }
export interface PlanExportVersion { name: string | null; v: number; base: number | null; vals: number[]; buy: number[] | null; sell: number[] | null; draft: boolean; eff: string }

/** Dựng sheet "KH năm YYYY" đúng bố cục mẫu; cột cuối ghi trạng thái (nháp, ban hành) và ngày hiệu lực. */
export function planSheet(year: number, list: { m: PlanExportMarket; versions: PlanExportVersion[] }[]): { name: string; rows: XCell[][]; widths: number[] } {
  const b = (v: string) => ({ v, s: 'b' as const });
  const rows: XCell[][] = [[], [b('TỶ GIÁ TRUNG BÌNH MUA VÀ BÁN CUỐI THÁNG')], [],
    ['', '', b('Mất giá cả năm (tỷ giá cuối kì)'), b('Tháng 12 năm trước'), ...[...Array(12)].map((_, k) => b('Tháng ' + (k + 1))), b('Trạng thái')]];
  for (const { m, versions } of list) {
    const n = ('n' + Math.min(4, m.dec + 2)) as Style, c = (x: number | null) => ({ v: x, s: n }), p = (x: number | null) => ({ v: x, s: 'pct' as const });
    const vs = versions.length ? versions : [{ name: `Ver 1_KH đầu năm ${year}`, v: 1, base: null, vals: [], buy: null, sell: null, draft: true, eff: '' }];
    vs.forEach((ver, j) => {
      const has = ver.vals.length === 12, base = ver.base;
      const r0 = has ? ver.vals[0] : null, ratio = (arr: number[] | null) => (arr && base && r0 ? base * (arr[0] / r0) : null);
      rows.push([j === 0 ? b(m.unit) : '', ver.name || `Ver ${ver.v}`, p(has && base ? ver.vals[11] / base - 1 : null), c(base), ...(has ? ver.vals.map(c) : Array(12).fill(null)),
        has ? (ver.draft ? 'Nháp' : 'Ban hành, hiệu lực từ ' + ver.eff.split('-').reverse().join('/')) : 'Chưa có số']);
      rows.push(['', '% tăng hàng tháng', '', '', ...(has ? ver.vals.map((x, k) => p(k === 0 ? (base ? x / base - 1 : null) : x / ver.vals[k - 1] - 1)) : [])]);
      rows.push(['', '%tăng lũy kế', '', '', ...(has ? ver.vals.map(x => p(base ? x / base - 1 : null)) : [])]);
      rows.push(['', 'Tỷ giá mua', '', c(ratio(ver.buy)), ...(ver.buy ? ver.buy.map(c) : [])]);
      rows.push(['', 'Tỷ giá bán', '', c(ratio(ver.sell)), ...(ver.sell ? ver.sell.map(c) : [])]);
    });
  }
  return { name: `KH năm ${year}`, rows, widths: [20, 34, 16, 14, ...Array(12).fill(13), 30] };
}

/** Mã đơn vị trong file kế hoạch: tên khác viết hoa (vd "VTG HO") nếu có, kèm tên thị trường trong ngoặc. */
export function unitLabel(m: { name: string; cur: string; aliases?: string }) {
  const code = (m.aliases || '').split(',').map(s => s.trim()).find(s => /^[A-Z][A-Z0-9 ]{2,11}$/.test(s) && s !== m.cur);
  return code ? `${code} (${m.name})` : m.name;
}
