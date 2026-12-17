// Đọc file .xlsx (một hoặc mọi sheet) ngay trong trình duyệt (giải nén bằng DecompressionStream), hoặc file CSV.
// Trả về mảng dòng, mỗi dòng là mảng giá trị ô (chuỗi hoặc số).

export type SheetValue = string | number | null;

async function inflate(buf: Uint8Array) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([buf as BlobPart]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

async function unzip(ab: ArrayBuffer) {
  const u8 = new Uint8Array(ab), dv = new DataView(ab);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('File không phải Excel (.xlsx) hợp lệ');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files: Record<string, { method: number; data: Uint8Array }> = {};
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true);
    const data = u8.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
    files[name] = { method, data };
    p += 46 + nl + xl + cl;
  }
  return async (name: string): Promise<string | null> => {
    const f = files[name];
    if (!f) return null;
    return dec.decode(f.method === 0 ? f.data : await inflate(f.data));
  };
}

const colIdx = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

async function openBook(file: File) {
  const get = await unzip(await file.arrayBuffer());
  const xml = (s: string | null) => new DOMParser().parseFromString(s || '', 'application/xml');
  const ssx = await get('xl/sharedStrings.xml');
  const shared = ssx ? [...xml(ssx).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const wb = xml(await get('xl/workbook.xml'));
  const rels = xml(await get('xl/_rels/workbook.xml.rels'));
  const sheets = [...wb.getElementsByTagName('sheet')].map(sh => ({ name: sh.getAttribute('name') || '', rid: sh.getAttribute('r:id') }));
  const read = async (rid: string | null): Promise<SheetValue[][]> => {
    const target = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid)?.getAttribute('Target') || 'worksheets/sheet1.xml';
    const sheet = xml(await get('xl/' + target.replace(/^\/?xl\//, '').replace(/^\//, '')));
    return [...sheet.getElementsByTagName('row')].map(r => {
      const out: (SheetValue | undefined)[] = [];
      for (const c of r.getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent;
        const val: SheetValue | undefined = t === 's' ? shared[Number(v)] : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'str' || t === 'b' ? v : v == null ? '' : Number(v);
        out[colIdx(c.getAttribute('r') || '')] = val;
      }
      return Array.from(out, x => (x === undefined ? '' : x));
    });
  };
  return { sheets, read };
}

/** Sheet đầu tiên của file .xlsx. */
export async function readXlsx(file: File): Promise<SheetValue[][]> {
  const b = await openBook(file);
  return b.read(b.sheets[0]?.rid ?? null);
}
/** Mọi sheet của file .xlsx, theo thứ tự trong file (dùng cho file Input nhiều sheet, mỗi sheet một thị trường). */
export async function readXlsxAll(file: File): Promise<{ name: string; rows: SheetValue[][] }[]> {
  const b = await openBook(file);
  const out = [];
  for (const sh of b.sheets) out.push({ name: sh.name, rows: await b.read(sh.rid) });
  return out;
}

export async function readCsv(file: File): Promise<SheetValue[][]> {
  const text = (await file.text()).replace(/^﻿/, '');
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}

export const readSheet = (f: File) => (/\.csv$/i.test(f.name) ? readCsv(f) : readXlsx(f));

// Ô ngày trong Excel có thể là số seri (ngày tính từ 1899-12-30) hoặc chuỗi dd/mm/yyyy, yyyy-mm-dd.
export function toYmd(v: unknown): string {
  if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); }
  const s = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
