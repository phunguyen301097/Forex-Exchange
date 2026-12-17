// Bộ đọc tỷ giá USD của từng nguồn. Chỉ đọc các địa chỉ cố định bên dưới; không nhận địa chỉ từ người gọi.
// Đọc nhẹ: tôn trọng robots.txt, tên bot rõ ràng, tần suất thấp (lịch chạy và khoảng cách thử lại đặt ở Quản trị).
// Nguồn chặn bot hoặc đòi xác minh thì báo "bị chặn", không tìm cách vượt qua.
// Đây là adapter (Hexagonal) của cổng RateReader: use case RatesBot gọi readSource, không biết từng trang đọc thế nào.
import { inflateSync } from 'node:zlib';
import https from 'node:https';
import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { cleanOpts } from '../../../../shared/contracts/readers.js';

export const UA = `VTG-TyGia-Bot/1.0 (+${process.env.BOT_CONTACT_URL || 'https://forex-exchange-sable.vercel.app'}; bot doc ty gia, tan suat thap)`;
const BOT = 'vtg-tygia-bot';
const T_OUT = 12000; // BCEL đôi khi mất hơn 10 giây

// NMB chỉ gửi chứng chỉ lá, thiếu mắt xích trung gian. Bổ sung đúng chứng chỉ trung gian công khai của DigiCert
// (tải từ địa chỉ do chính chứng chỉ ghi, khoá theo dấu vân tay), vẫn kiểm tra đầy đủ, không tắt xác minh TLS.
const ICA = { url: 'http://cacerts.digicert.com/DigiCertGlobalG2TLSRSASHA2562020CA1-1.crt',
  fp: 'C8:02:5F:9F:C6:5F:DF:C9:5B:3C:A8:CC:78:67:B9:A5:87:B5:27:79:73:95:79:17:46:3F:C8:13:D0:B6:25:A9' };
let icaP: Promise<string[]> | null = null;
function extraCa(): Promise<string[]> {
  if (!icaP) icaP = (async () => {
    const r = await fetch(ICA.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(6000) });
    const x = new X509Certificate(Buffer.from(await r.arrayBuffer()));
    if (x.fingerprint256 !== ICA.fp) throw new Error('chứng chỉ trung gian không khớp dấu vân tay');
    return [...tls.rootCertificates, x.toString()];
  })().catch(e => { icaP = null; throw e; });
  return icaP;
}
/** Phản hồi HTTP ở mức bộ đọc cần (giống fetch). */
interface Resp { status: number; ok: boolean; headers: { get(k: string): string | null }; text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer | Buffer> }
interface GoOpts { headers: Record<string, string>; timeout: number; ca?: string[]; manual?: boolean }
// gọi https với bộ CA bổ sung; trả về đối tượng giống fetch ở mức cần dùng
function fetchCa(u: string, { headers, timeout, ca }: GoOpts): Promise<Resp> {
  return new Promise((res, rej) => {
    const rq = https.get(u, { headers, ca, timeout }, r => {
      const ch: Buffer[] = []; r.on('data', (c: Buffer) => ch.push(c));
      r.on('end', () => { const b = Buffer.concat(ch), st = r.statusCode || 0; res({ status: st, ok: st >= 200 && st < 300, headers: { get: k => String(r.headers[k.toLowerCase()] ?? '') || null }, text: async () => b.toString('utf8'), arrayBuffer: async () => b }); });
    });
    rq.on('error', e => rej(Object.assign(new Error(e.message), { cause: e })));
    rq.on('timeout', () => { rq.destroy(); const e = new Error('timeout'); e.name = 'TimeoutError'; rej(e); });
  });
}
const go = (u: string, { headers, timeout, ca, manual }: GoOpts): Promise<Resp> => (ca ? fetchCa(u, { headers, timeout, ca }) : fetch(u, { headers, redirect: manual ? 'manual' : 'follow', signal: AbortSignal.timeout(timeout) }));

export type ReadStatus = 'ok' | 'stale' | 'blocked' | 'error' | 'format' | 'browser';
export class Stop extends Error { constructor(readonly status: ReadStatus, reason: string, readonly http?: number) { super(reason); } }

type RobotRule = [string, string];
const robotsCache = new Map<string, Promise<{ rules: RobotRule[]; note: string }>>();
async function robotsAllows(u: string, ca?: string[]) {
  const { origin, pathname, search } = new URL(u);
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, (async () => {
      try {
        const r = await go(origin + '/robots.txt', { headers: { 'user-agent': UA }, manual: true, timeout: 5000, ca });
        if (r.status !== 200) return { rules: [], note: 'không có robots.txt' };
        const t = await r.text();
        if (/<html/i.test(t.slice(0, 500))) return { rules: [], note: 'không có robots.txt' };
        return { rules: parseRobots(t), note: 'có robots.txt' };
      } catch { return { rules: [], note: 'không đọc được robots.txt' }; }
    })());
  }
  const rb = (await robotsCache.get(origin))!;
  let best: RobotRule | null = null;
  for (const [type, p] of rb.rules) if (p && robotsMatch(p, pathname + search) && (!best || p.length > best[1].length || (p.length === best[1].length && type === 'allow'))) best = [type, p];
  return { ok: !best || best[0] === 'allow', note: rb.note };
}
/** Khớp một dòng Allow/Disallow với đường dẫn: hỗ trợ ký tự đại diện * và dấu $ (cuối đường dẫn) như máy tìm kiếm lớn. */
export function robotsMatch(pattern: string, path: string): boolean {
  if (!/[*$]/.test(pattern)) return path.startsWith(pattern);
  const end = pattern.endsWith('$'), body = end ? pattern.slice(0, -1) : pattern;
  const re = '^' + body.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (end ? '$' : '');
  return new RegExp(re).test(path);
}
export function parseRobots(t: string): RobotRule[] {
  // gom các nhóm áp dụng cho bot này; không có nhóm riêng thì dùng nhóm "*"
  const groups: { ua: string[]; rules: RobotRule[] }[] = []; let cur: { ua: string[]; rules: RobotRule[] } | null = null, inUA = false;
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'user-agent') { if (!inUA || !cur) { cur = { ua: [], rules: [] }; groups.push(cur); } cur.ua.push(v.toLowerCase()); inUA = true; }
    else { inUA = false; if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push([k, v]); }
  }
  const mine = groups.filter(g => g.ua.some(a => a !== '*' && BOT.includes(a)));
  return (mine.length ? mine : groups.filter(g => g.ua.includes('*'))).flatMap(g => g.rules);
}

interface Page { http: number; txt: string; buf: Buffer; robots: string; ct: string }
async function get(u: string, { binary = false, ca }: { binary?: boolean; ca?: string[] } = {}): Promise<Page> {
  const rb = await robotsAllows(u, ca);
  if (!rb.ok) throw new Stop('blocked', 'robots.txt của trang không cho bot đọc địa chỉ này');
  let r: Resp;
  try { r = await go(u, { headers: { 'user-agent': UA, accept: binary ? 'application/pdf,*/*' : 'text/html,application/json,text/plain,*/*' }, timeout: T_OUT, ca }); }
  catch (e: any) {
    const c = e.cause?.code || '';
    throw new Stop('error', e.name === 'TimeoutError' ? 'Quá 12 giây không phản hồi'
      : /LEAF_SIGNATURE|ISSUER_CERT|SELF_SIGNED|CERT_/.test(c) ? 'Chứng chỉ bảo mật của trang thiếu mắt xích trung gian; trình duyệt tự bù được nhưng máy chủ thì không (' + c + ')'
      : 'Không kết nối được (' + (c || e.message) + ')');
  }
  if ([401, 403, 429, 451].includes(r.status)) throw new Stop('blocked', 'Trang từ chối bot (mã ' + r.status + ')', r.status);
  const buf = Buffer.from((await r.arrayBuffer()) as ArrayBuffer);
  const txt = binary ? '' : buf.toString('utf8');
  if (!binary && /_Incapsula_Resource|Incapsula incident/i.test(txt)) throw new Stop('blocked', 'Trang có lớp chống bot (Imperva Incapsula); bot không vượt qua lớp này', r.status);
  // trang chặn thật thường ngắn; trang đầy đủ có thể chứa chữ "captcha" của form liên hệ nên không coi là bị chặn
  if (!binary && (/cf-challenge|challenge-platform|Attention Required|are you a robot/i.test(txt) || (txt.length < 30000 && /captcha|Access Denied/i.test(txt)))) throw new Stop('blocked', 'Trang đòi xác minh người dùng (captcha)', r.status);
  if (!r.ok) throw new Stop('error', 'Trang trả mã ' + r.status, r.status);
  return { http: r.status, txt, buf, robots: rb.note, ct: r.headers.get('content-type') || '' };
}

const text = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<input[^>]*?value="([^"]*)"[^>]*>/gi, ' $1 ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
export const num = (x: unknown): number | null => {
  let s = String(x); // "22,392" "3.466" "2 978,50" "2.978,50"
  s = s.trim().replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const v = parseFloat(s); return isFinite(v) ? v : null;
};
const isoLocal = (tz: string, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const MOIS: Record<string, number> = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const MON: Record<string, number> = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const p2 = (n: number | string) => String(n).padStart(2, '0');

// Đọc chữ trong PDF đơn giản (luồng nén Flate, chuỗi trong Tj/TJ). PDF dùng phông mã hoá riêng sẽ không đọc được.
export function pdfText(buf: Buffer): string {
  const s = buf.toString('latin1'); let out = ''; let i = 0, n = 0;
  while ((i = s.indexOf('stream', i)) >= 0 && n < 400) {
    n++;
    let st = i + 6; if (s[st] === '\r') st++; if (s[st] === '\n') st++;
    const end = s.indexOf('endstream', st); if (end < 0) break;
    const dict = s.slice(Math.max(0, i - 300), i);
    let data: Buffer = buf.subarray(st, end);
    if (/FlateDecode/.test(dict)) { try { data = inflateSync(data); } catch { i = end; continue; } }
    const c = data.toString('latin1');
    if (/Tj|TJ/.test(c)) {
      const parts = c.match(/\((?:\\.|[^\\)])*\)|\]\s*TJ|Tj|T\*|Td|TD|ET/g) || [];
      for (const p of parts) out += p[0] === '(' ? p.slice(1, -1).replace(/\\(\d{3})/g, (_: string, o: string) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1') : ' ';
      out += '\n';
    }
    i = end + 9;
  }
  return out.replace(/[ \t]+/g, ' ');
}
/** Nguồn cần đọc: khoá bộ đọc, múi giờ thị trường, mã tiền (Binance P2P cần), tham số riêng (Quản trị › Nguồn). */
export interface ReaderSource { reader: string; tz: string; cur?: string; opts?: Record<string, unknown> | null }
type Opts = Record<string, string | number | null>;
/** Số một bộ đọc trả về trước khi chuẩn hoá. */
interface RawReading { http?: number; robots?: string; url?: string; buy: number | null; sell: number | null; date: string | null; time?: string | null; note?: string; ref?: number | null; refDate?: string | null }
interface Reader { id: string; name: string; kind: string; tz?: string; method: string; url(): string; read(u: string, src: ReaderSource, o: Opts): Promise<RawReading> }
/** Kết quả đọc thống nhất mà bot lưu vào bot_result. */
export interface Reading {
  url: string; readAt: string; status: ReadStatus; reason: string; ms: number; http?: number | null;
  buy?: number; sell?: number; mid?: number; ref?: number | null; refDate?: string | null; srcDate?: string | null; srcTime?: string | null; note?: string; robots?: string;
}
// mỗi bộ đọc: địa chỉ cố định và cách đọc. Khoá (vcb, bcel…) khớp cột source.reader trong cơ sở dữ liệu.
const LIST: Reader[] = [
  { id: 'vcb', name: 'Vietcombank', kind: 'Ngân hàng thương mại', tz: 'Asia/Ho_Chi_Minh', method: 'File máy đọc (JSON)',
    url: () => 'https://www.vietcombank.com.vn/api/exchangerates?date=' + isoLocal('Asia/Ho_Chi_Minh'),
    async read(u) {
      const r = await get(u); let j: any; try { j = JSON.parse(r.txt); } catch { throw new Stop('format', 'Không phải JSON', r.http); }
      const x = (j.Data || []).find((d: any) => d.currencyCode === 'USD'); if (!x) throw new Stop('format', 'Không có dòng USD', r.http);
      const date = String(j.UpdatedDate || j.Date || '').slice(0, 10);
      return { ...r, buy: num(x.transfer), sell: num(x.sell), date, time: String(j.UpdatedDate || '').slice(11, 16), note: 'Mua = mua chuyển khoản ' + x.transfer + ', tiền mặt ' + x.cash };
    } },
  { id: 'bcel', name: 'BCEL', kind: 'Ngân hàng thương mại', tz: 'Asia/Vientiane', method: 'Đọc trang web',
    // trang tỷ giá đầy đủ: mỗi dòng USD theo mệnh giá có 3 cột mua (NOTE, BILL, EFT) và cột bán (Sell Rates)
    url: () => 'https://www.bcel.com.la/bcel/exchange-rate.html?lang=en',
    async read(u, _src, o) { return parseBcel(await get(u), o); } },
  { id: 'sunat', name: 'SUNAT', kind: 'Cơ quan thuế', tz: 'America/Lima', method: 'Tệp văn bản công khai',
    url: () => 'https://www.sunat.gob.pe/a/txt/tipoCambio.txt',
    async read(u) {
      const r = await get(u), m = r.txt.match(/(\d{2})\/(\d{2})\/(\d{4})\|([\d.]+)\|([\d.]+)/);
      if (!m) throw new Stop(/<html/i.test(r.txt) ? 'blocked' : 'format', /<html/i.test(r.txt) ? 'Trang trả về trang HTML thay vì số (có thể là chặn bot)' : 'Định dạng tệp đã đổi', r.http);
      return { ...r, buy: +m[4], sell: +m[5], date: `${m[3]}-${m[2]}-${m[1]}` };
    } },
  { id: 'brb', name: 'BRB', kind: 'Ngân hàng trung ương', tz: 'Africa/Bujumbura', method: 'Đọc trang web',
    url: () => 'https://www.brb.bi/',
    async read(u) {
      // trang chủ có bảng "Taux de change du jour" (HTML tĩnh): USD mua, trung bình, bán; ngày lấy từ mục "Cours de change du dd-mm-yyyy" mới nhất
      const r = await get(u), t = text(r.txt), k = t.search(/Taux de change du jour/i);
      const m = k < 0 ? null : t.slice(k, k + 600).match(/\bUSD\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)/);
      if (!m) throw new Stop('format', 'Không tìm thấy bảng tỷ giá trong ngày trên trang chủ', r.http);
      const d = t.match(/Cours de change du (\d{2})-(\d{2})-(\d{4})/i);
      return { ...r, buy: num(m[1]), sell: num(m[3]), date: d ? `${d[3]}-${d[2]}-${d[1]}` : null, note: 'Taux moyen ' + m[2] };
    } },
  { id: 'nmb', name: 'NMB', kind: 'Ngân hàng thương mại', tz: 'Africa/Dar_es_Salaam', method: 'Đọc trang web',
    url: () => 'https://www.nmbbank.co.tz/treasury/foreign-exchange/nmb-daily-exchange-rates',
    async read(u) {
      let ca: string[]; try { ca = await extraCa(); } catch (e: any) { throw new Stop('error', 'Không tải được chứng chỉ trung gian để kiểm tra trang NMB (' + e.message + ')'); }
      const r = await get(u, { ca }), t = text(r.txt), k = t.search(/NON CASH EXCHANGE RATES/i);
      const m = (k < 0 ? t : t.slice(k, k + 800)).match(/\bUSD\s+([\d,.]+)\s+([\d,.]+)/);
      if (!m) throw new Stop('format', 'Không tìm thấy dòng USD trong bảng tỷ giá chuyển khoản', r.http);
      return { ...r, buy: num(m[1]), sell: num(m[2]), date: null, note: 'Giá chuyển khoản (non cash). Trang không ghi ngày, coi là giá đang niêm yết' };
    } },
  { id: 'unibank', name: 'Unibank', kind: 'Ngân hàng thương mại', tz: 'America/Port-au-Prince', method: 'Đọc trang web',
    url: () => 'https://www.unibankhaiti.com/',
    async read(u) {
      const r = await get(u), t = text(r.txt);
      const b = t.match(/(?:Purchase|Achat)[^\d]{0,80}?HTG\s*([\d.,]+)/i), s = t.match(/(?:Sale|Vente)[^\d]{0,80}?HTG\s*([\d.,]+)/i);
      if (!b || !s) throw new Stop('browser', 'Trang chỉ hiện tỷ giá sau khi trình duyệt chạy JavaScript; cần trình duyệt không đầu để đọc', r.http);
      const ref = t.match(/BRH reference rate\s*:?\s*([\d.,]+)/i);
      return { ...r, buy: num(b[1]), sell: num(s[1]), date: null, note: ref ? 'Tỷ giá tham chiếu BRH ' + ref[1] : '' };
    } },
  { id: 'brh_unibank', name: 'Unibank (qua BRH)', kind: 'Ngân hàng trung ương công bố giá ngân hàng thương mại', tz: 'America/Port-au-Prince', method: 'Đọc trang web',
    // BRH đăng bảng giá mua, bán mà từng ngân hàng niêm yết (HTML tĩnh); lấy dòng Unibank. Không đọc thẳng unibankhaiti.com vì trang đó có lớp chống bot.
    url: () => 'https://www.brh.ht/taux-affiches-par-les-banques-et-les-agents-de-change-2/',
    async read(u) { return { ...parseBrhBanks(await get(u)) }; } },
  { id: 'bancomoc', name: 'Banco de Moçambique', kind: 'Ngân hàng trung ương', tz: 'Africa/Maputo', method: 'File máy đọc (JSON)',
    // bảng "Taxa de Câmbio" trên trang chủ lấy số từ địa chỉ JSON công khai này (cập nhật nhiều lần trong ngày)
    url: () => 'https://www.bancomoc.mz/bmapi/exchangerates',
    async read(u) {
      const r = await get(u); let j: any; try { j = JSON.parse(r.txt); } catch { throw new Stop('format', 'Không phải JSON', r.http); }
      const x = (j.rates || []).find((z: any) => z.currency === 'USD'); if (!x) throw new Stop('format', 'Không có dòng USD', r.http);
      const d = String(j.date || '').match(/^(\d{4})(\d{2})(\d{2})/), tm = String(j.lastUpdate || '').match(/\s(\d{2}:\d{2})/);
      return { ...r, buy: num(x.buy), sell: num(x.sell), date: d ? `${d[1]}-${d[2]}-${d[3]}` : null, time: tm ? tm[1] : null, note: 'Cập nhật nhiều lần trong ngày' };
    } },
  { id: 'cbm', name: 'NH Trung ương Myanmar', kind: 'Ngân hàng trung ương', tz: 'Asia/Yangon', method: 'File máy đọc (JSON)',
    url: () => 'https://forex.cbm.gov.mm/api/latest',
    async read(u) {
      const r = await get(u); let j: any; try { j = JSON.parse(r.txt); } catch { throw new Stop('format', 'Không phải JSON', r.http); }
      const v = num(j.rates?.USD); if (v == null) throw new Stop('format', 'Không có giá USD', r.http);
      const d = j.timestamp ? new Date(+j.timestamp * 1000) : null;
      const date = d ? isoLocal('Asia/Yangon', d) : null;
      return { ...r, buy: v, sell: v, date, note: 'Một giá tham chiếu' };
    } },
  { id: 'bcrd', name: 'Banco Central RD', kind: 'Ngân hàng trung ương', tz: 'America/Santo_Domingo', method: 'Đọc trang web',
    url: () => 'https://www.bancentral.gov.do/',
    async read(u) {
      const r = await get(u), t = text(r.txt), m = t.match(/Compra\s*\$?\s*([\d.,]+)\s*Venta\s*\$?\s*([\d.,]+)/i);
      if (!m) throw new Stop(t.length < 1500 ? 'browser' : 'format', t.length < 1500 ? 'Trang chỉ hiện số sau khi chạy JavaScript' : 'Không tìm thấy Compra/Venta trên trang', r.http);
      const d = t.match(/Tipo de cambio\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/i);
      const mo = d ? MON[d[2].toLowerCase()] : undefined;
      return { ...r, buy: num(m[1]), sell: num(m[2]), date: d && mo ? `${d[3]}-${p2(mo)}-${p2(d[1])}` : null };
    } },
];

const BCEL_BUY_COLS = ['NOTE', 'BILL', 'EFT'];
/** Đọc dòng USD theo mệnh giá trên trang tỷ giá BCEL. o.row: dòng mệnh giá (vd 50-100); o.buyCol: NOTE, BILL hoặc EFT. */
export function parseBcel(r: { txt: string; http?: number; robots?: string; url?: string }, o: Opts): RawReading {
  const t = text(r.txt), row = String(o.row || '50-100').split('-').map(x => x.trim());
  const re = new RegExp(`\\bUSD\\s*${row[0]}\\s*-\\s*${row[1] ?? ''}\\s+([\\d,.]+)\\s+([\\d,.]+)\\s+([\\d,.]+)\\s+([\\d,.]+)`);
  const m = t.match(re);
  if (!m) throw new Stop(t.length < 1500 ? 'browser' : 'format', t.length < 1500 ? 'Trang chỉ hiện số sau khi chạy JavaScript' : `Không tìm thấy dòng USD ${o.row} trên trang tỷ giá`, r.http);
  const ci = Math.max(0, BCEL_BUY_COLS.indexOf(String(o.buyCol || 'BILL')));
  const d = t.match(/Date\s*:?\s*(20\d\d-\d\d-\d\d)/) || t.match(/(20\d\d-\d\d-\d\d)/);
  return { ...r, buy: num(m[1 + ci]), sell: num(m[4]), date: d ? d[1] : null, note: `Dòng USD ${o.row}: NOTE ${m[1]}, BILL ${m[2]}, EFT ${m[3]}, bán ${m[4]}` };
}

/** Đọc dòng Unibank trong bảng "Taux affichés par les banques" của BRH. Tách riêng để kiểm thử bằng HTML mẫu. */
export function parseBrhBanks(r: { txt: string; http?: number; robots?: string; url?: string }): RawReading {
  const t = text(r.txt), k = t.search(/\bUnibank\b/i);
  const m = k < 0 ? null : t.slice(k, k + 200).match(/Unibank\D{0,40}?(\d{2,3}[.,]\d{2,4})\D{1,40}?(\d{2,3}[.,]\d{2,4})/i);
  if (!m) throw new Stop('format', 'Không tìm thấy dòng Unibank trong bảng giá các ngân hàng của BRH', r.http);
  // HTG có 2–4 chữ số thập phân (vd 129.5000), không có dấu tách hàng nghìn: đọc thẳng, tránh hiểu nhầm 130.461 là 130461
  const dec = (x: string) => { const v = parseFloat(x.replace(',', '.')); return isFinite(v) ? v : null; };
  const buy = dec(m[1]), sell = dec(m[2]);
  if (buy == null || sell == null || buy > sell) throw new Stop('format', 'Số Unibank trên trang BRH không hợp lệ (mua phải nhỏ hơn bán)', r.http);
  const plain = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const d = plain.match(/(\d{1,2})\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(20\d\d)/);
  return { ...r, buy, sell, date: d ? `${d[3]}-${p2(MOIS[d[2]])}-${p2(d[1])}` : null, note: 'Giá Unibank niêm yết, theo bảng công bố của BRH' };
}

// Binance P2P: giá tự do quy đổi qua USDT, theo tài liệu chính thức của Binance (Binance Skills Hub, mục P2P):
// địa chỉ công khai, không cần đăng nhập, trên www.binance.com. Không dùng địa chỉ nội bộ của trang web, không vượt lớp chống bot.
// Trung vị giá của N quảng cáo đầu mỗi chiều (N là tham số nguồn). Mua = chiều người dùng bán USDT (giá thấp), Bán = chiều người dùng mua USDT (giá cao).
const BN = 'https://www.binance.com/bapi/c2c/v1/public/c2c/agent';
const median = (a: number[]): number | null => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; };
/** Lấy giá từ một phần tử danh sách quảng cáo (chấp nhận cả dạng { adv: { price } } và { price }). */
export const adPrice = (x: any): number | null => { const v = num(x?.adv?.price ?? x?.price); return v != null && v > 0 ? v : null; };
/** Danh sách phần tử trong phản hồi: data là mảng, hoặc data.list / data.data / data.ads. */
export const adList = (j: any): any[] => (Array.isArray(j?.data) ? j.data : Array.isArray(j?.data?.list) ? j.data.list : Array.isArray(j?.data?.data) ? j.data.data : Array.isArray(j?.data?.ads) ? j.data.ads : []);
async function bnGet(path: string) {
  const u = BN + path, rb = await robotsAllows(u);
  if (!rb.ok) throw new Stop('blocked', 'robots.txt của trang không cho bot đọc địa chỉ này');
  let r: Response;
  try { r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(T_OUT) }); }
  catch (e: any) { throw new Stop('error', e.name === 'TimeoutError' ? 'Quá 12 giây không phản hồi' : 'Không kết nối được (' + (e.cause?.code || e.message) + ')'); }
  if ([401, 403, 429, 451].includes(r.status)) throw new Stop('blocked', 'Binance từ chối (mã ' + r.status + ')', r.status);
  if (!r.ok) throw new Stop('error', 'Binance trả mã ' + r.status, r.status);
  let j: any; try { j = await r.json(); } catch { throw new Stop('format', 'Không phải JSON', r.status); }
  if (j && j.success === false) throw new Stop('format', 'Binance báo lỗi: ' + String(j.message || j.code || '').slice(0, 120), r.status);
  return { http: r.status, j, robots: rb.note };
}
async function p2pSide(fiat: string, tradeType: 'BUY' | 'SELL', o: Opts) {
  const q = new URLSearchParams({ fiat, asset: 'USDT', tradeType, limit: String(o.rows ?? 10) });
  if (o.payMethod) q.set('tradeMethodIdentifiers', String(o.payMethod));
  const a = await bnGet('/ad-list?' + q);
  const prices = adList(a.j).map(adPrice).filter((v): v is number => v != null);
  if (prices.length) return { http: a.http, robots: a.robots, n: prices.length, med: median(prices), how: 'quảng cáo' };
  // không có quảng cáo: thử giá tham khảo của Binance cho chiều này
  const p = await bnGet('/quote-price?' + new URLSearchParams({ fiat, asset: 'USDT', tradeType }));
  const d = p.j?.data, v = num(Array.isArray(d) ? d[0]?.price ?? d[0] : d?.price ?? d?.referencePrice ?? d);
  return { http: p.http, robots: p.robots, n: 0, med: v != null && v > 0 ? v : null, how: 'giá tham khảo' };
}
LIST.push({ id: 'binance', name: 'Binance P2P', kind: 'Sàn P2P', method: 'File máy đọc (JSON)', url: () => BN + '/ad-list',
  async read(_u, src, o) {
    const fiat = String(src.cur);
    const b = await p2pSide(fiat, 'SELL', o), s2 = await p2pSide(fiat, 'BUY', o);
    if (b.med == null && s2.med == null) throw new Stop('format', 'Binance không có quảng cáo hay giá tham khảo USDT/' + fiat, b.http);
    const buy = b.med ?? s2.med, sell = s2.med ?? b.med;
    const part = (x: typeof b, side: string) => (x.n ? `trung vị ${x.n} quảng cáo ${side}` : x.med != null ? `giá tham khảo chiều ${side}` : `không có số chiều ${side}`);
    return { http: b.http, robots: b.robots, buy, sell, date: null, note: `USDT/${fiat}: ${part(b, 'mua')}, ${part(s2, 'bán')}` };
  } });

export const READERS: Record<string, Reader> = Object.fromEntries(LIST.map(x => [x.id, x]));
/** Bộ đọc dùng được cho mọi thị trường (đọc theo mã tiền của thị trường); các bộ đọc khác gắn với một trang của một nước. */
export const ANY_CURRENCY = new Set(['binance']);
/** Danh sách bộ đọc cho Quản trị › Nguồn (chọn bot cho từng thị trường). Trang mới chưa có bộ đọc thì bổ sung trong mã nguồn. */
export const readerList = () => [
  { id: 'manual', name: 'Nhập tay', method: 'Chuyên viên nhập', host: '', tz: null as string | null, anyCurrency: true },
  ...LIST.map(x => ({ id: x.id, name: x.name, method: x.method, host: hostOf(x.url()), tz: x.tz || null, anyCurrency: ANY_CURRENCY.has(x.id) })),
];
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Đọc một nguồn. src: { reader, tz (múi giờ thị trường), cur }. Trả kết quả thống nhất, không ném lỗi.
export async function readSource(src: ReaderSource): Promise<Reading> {
  const R = READERS[src.reader];
  const t0 = Date.now();
  if (!R) return { status: 'error', reason: 'Nguồn này không có bot đọc (nhập tay)', ms: 0, readAt: new Date().toISOString() } as Reading;
  const u = R.url();
  const base = { url: u, readAt: new Date().toISOString() };
  try {
    const o = cleanOpts(src.reader, src.opts);
    const r = await R.read(u, src, o);
    if (r.buy == null || r.sell == null || !(r.buy > 0) || !(r.sell > 0)) throw new Stop('format', 'Số đọc được không hợp lệ', r.http);
    // hệ số mua bán (Quản trị › Nguồn): vd Myanmar mua = giá CBM × 99,7%, bán = × 100,3%
    const fb = Number(o.buyPct ?? 100) / 100, fs = Number(o.sellPct ?? 100) / 100;
    if (fb !== 1 || fs !== 1) { r.note = [r.note, `Số nguồn ${r.buy}/${r.sell}, hệ số mua ${o.buyPct}%, bán ${o.sellPct}%`].filter(Boolean).join('. '); r.buy *= fb; r.sell *= fs; }
    const today = isoLocal(src.tz);
    const stale = !!r.date && r.date < today;
    return { ...base, url: r.url || u, status: stale ? 'stale' : 'ok', reason: stale ? 'Nguồn chưa có số ngày ' + today.split('-').reverse().join('/') + ', đang hiện số ngày ' + r.date!.split('-').reverse().join('/') : '',
      buy: r.buy, sell: r.sell, mid: (r.buy + r.sell) / 2, ref: r.ref ?? null, refDate: r.refDate ?? null, srcDate: r.date || null, srcTime: r.time || null, note: r.note || '', robots: r.robots, http: r.http, ms: Date.now() - t0 };
  } catch (e: any) {
    return { ...base, status: e instanceof Stop ? e.status : 'error', reason: e instanceof Stop ? e.message : 'Lỗi khi đọc: ' + e.message, http: e.http || null, ms: Date.now() - t0 };
  }
}
