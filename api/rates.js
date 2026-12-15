// Bot thử đọc tỷ giá USD từ 9 nguồn gốc. Chỉ đọc và trả kết quả, không lưu gì.
// Chỉ đọc các địa chỉ cố định bên dưới; không nhận địa chỉ từ người gọi.
// Đọc nhẹ: tôn trọng robots.txt, tên bot rõ ràng, kết quả giữ ở bộ nhớ đệm 10 phút.
// Nguồn chặn bot hoặc đòi xác minh thì báo "bị chặn", không tìm cách vượt qua.
import { inflateSync } from 'node:zlib';

const UA = 'VTG-TyGia-Demo/0.1 (+https://forex-exchange-sable.vercel.app; bot doc thu ty gia, tan suat thap)';
const BOT = 'vtg-tygia-demo';
const T_OUT = 9000;

class Stop extends Error { constructor(status, reason, http) { super(reason); this.status = status; this.http = http; } }

const robotsCache = new Map();
async function robotsAllows(u) {
  const { origin, pathname } = new URL(u);
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, (async () => {
      try {
        const r = await fetch(origin + '/robots.txt', { headers: { 'user-agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
        if (r.status !== 200) return { rules: [], note: 'không có robots.txt' };
        const t = await r.text();
        if (/<html/i.test(t.slice(0, 500))) return { rules: [], note: 'không có robots.txt' };
        return { rules: parseRobots(t), note: 'có robots.txt' };
      } catch { return { rules: [], note: 'không đọc được robots.txt' }; }
    })());
  }
  const rb = await robotsCache.get(origin);
  let best = null;
  for (const [type, p] of rb.rules) if (p && pathname.startsWith(p) && (!best || p.length > best[1].length || (p.length === best[1].length && type === 'allow'))) best = [type, p];
  return { ok: !best || best[0] === 'allow', note: rb.note };
}
function parseRobots(t) {
  // gom các nhóm áp dụng cho bot này; không có nhóm riêng thì dùng nhóm "*"
  const groups = []; let cur = null, inUA = false;
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === 'user-agent') { if (!inUA) { cur = { ua: [], rules: [] }; groups.push(cur); } cur.ua.push(v.toLowerCase()); inUA = true; }
    else { inUA = false; if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push([k, v]); }
  }
  const mine = groups.filter(g => g.ua.some(a => a !== '*' && BOT.includes(a)));
  return (mine.length ? mine : groups.filter(g => g.ua.includes('*'))).flatMap(g => g.rules);
}

async function get(u, { binary = false } = {}) {
  const rb = await robotsAllows(u);
  if (!rb.ok) throw new Stop('blocked', 'robots.txt của trang không cho bot đọc địa chỉ này');
  let r;
  try { r = await fetch(u, { headers: { 'user-agent': UA, accept: binary ? 'application/pdf,*/*' : 'text/html,application/json,text/plain,*/*' }, signal: AbortSignal.timeout(T_OUT) }); }
  catch (e) {
    const c = e.cause?.code || '';
    throw new Stop('error', e.name === 'TimeoutError' ? 'Quá 9 giây không phản hồi'
      : /LEAF_SIGNATURE|ISSUER_CERT|SELF_SIGNED|CERT_/.test(c) ? 'Chứng chỉ bảo mật của trang thiếu mắt xích trung gian; trình duyệt tự bù được nhưng máy chủ thì không (' + c + ')'
      : 'Không kết nối được (' + (c || e.message) + ')');
  }
  if ([401, 403, 429, 451].includes(r.status)) throw new Stop('blocked', 'Trang từ chối bot (mã ' + r.status + ')', r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  const txt = binary ? '' : buf.toString('utf8');
  if (!binary && /captcha|cf-challenge|challenge-platform|Attention Required|Access Denied|are you a robot/i.test(txt)) throw new Stop('blocked', 'Trang đòi xác minh người dùng (captcha)', r.status);
  if (!r.ok) throw new Stop('error', 'Trang trả mã ' + r.status, r.status);
  return { http: r.status, txt, buf, robots: rb.note, ct: r.headers.get('content-type') || '' };
}

const text = h => h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<input[^>]*?value="([^"]*)"[^>]*>/gi, ' $1 ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
export const num = s => { // "22,392" "3.466" "2 978,50" "2.978,50"
  s = String(s).trim().replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const v = parseFloat(s); return isFinite(v) ? v : null;
};
const isoLocal = (tz, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
// các ngày trước hôm nay (theo múi giờ của nguồn), mới nhất trước: dùng tìm giá chốt ngày trước làm tham chiếu
const prevDays = (tz, n = 6) => [...Array(n)].map((_, k) => isoLocal(tz, new Date(Date.now() - (k + 1) * 864e5)));
const MON = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const p2 = n => String(n).padStart(2, '0');

// Đọc chữ trong PDF đơn giản (luồng nén Flate, chuỗi trong Tj/TJ). PDF dùng phông mã hoá riêng sẽ không đọc được.
export function pdfText(buf) {
  const s = buf.toString('latin1'); let out = ''; let i = 0, n = 0;
  while ((i = s.indexOf('stream', i)) >= 0 && n < 400) {
    n++;
    let st = i + 6; if (s[st] === '\r') st++; if (s[st] === '\n') st++;
    const end = s.indexOf('endstream', st); if (end < 0) break;
    const dict = s.slice(Math.max(0, i - 300), i);
    let data = buf.subarray(st, end);
    if (/FlateDecode/.test(dict)) { try { data = inflateSync(data); } catch { i = end; continue; } }
    const c = data.toString('latin1');
    if (/Tj|TJ/.test(c)) {
      const parts = c.match(/\((?:\\.|[^\\)])*\)|\]\s*TJ|Tj|T\*|Td|TD|ET/g) || [];
      for (const p of parts) out += p[0] === '(' ? p.slice(1, -1).replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1') : ' ';
      out += '\n';
    }
    i = end + 9;
  }
  return out.replace(/[ \t]+/g, ' ');
}
async function pdfFrom(home, re) {
  const h = await get(home);
  const links = [...h.txt.matchAll(/href="([^"]+\.pdf[^"]*)"/gi)].map(m => new URL(m[1].replace(/&amp;/g, '&'), home).href).filter(u => re.test(decodeURIComponent(u)));
  if (!links.length) throw new Stop('format', 'Trang chủ không có liên kết tới file PDF tỷ giá; bản thử chưa tìm được file của ngày', h.http);
  const f = await get(links[0], { binary: true });
  const t = pdfText(f.buf);
  const k = t.search(/\bUSD\b|DOLLAR\s+US|D[ÓO]LAR\s+(?:DOS\s+)?(?:EUA|AMERICANO)/i);
  const ns = k < 0 ? [] : (t.slice(k, k + 160).match(/\d{1,3}(?:[ \u00a0.]\d{3})+(?:,\d+)?|\d+[.,]\d+|\d{3,}/g) || []).map(num).filter(v => v > 1);
  if (ns.length < 1) throw new Stop('format', 'Đã tải được file PDF nhưng không tách được dòng USD (PDF dùng phông mã hoá riêng)', f.http);
  const m = [null, ns[0], ns[1] ?? ns[0], ns[2]];
  return { m, url: links[0], robots: f.robots, http: f.http };
}

// mỗi nguồn: địa chỉ cố định và cách đọc
const SRC = [
  { id: 'vn', name: 'Vietcombank', kind: 'Ngân hàng thương mại', tz: 'Asia/Ho_Chi_Minh', method: 'File máy đọc (JSON)',
    url: () => 'https://www.vietcombank.com.vn/api/exchangerates?date=' + isoLocal('Asia/Ho_Chi_Minh'),
    async read(u) {
      const r = await get(u); let j; try { j = JSON.parse(r.txt); } catch { throw new Stop('format', 'Không phải JSON', r.http); }
      const x = (j.Data || []).find(d => d.currencyCode === 'USD'); if (!x) throw new Stop('format', 'Không có dòng USD', r.http);
      const date = String(j.UpdatedDate || j.Date || '').slice(0, 10);
      // tham chiếu cùng nguồn: giá chốt của ngày có số gần nhất trước ngày này (Vietcombank cho đọc theo ngày)
      let ref = null, refDate = null;
      for (const d of prevDays('Asia/Ho_Chi_Minh').filter(d => !date || d < date)) {
        try {
          const p = await get('https://www.vietcombank.com.vn/api/exchangerates?date=' + d); const pj = JSON.parse(p.txt);
          const px = (pj.Data || []).find(z => z.currencyCode === 'USD'); const pd = String(pj.UpdatedDate || pj.Date || '').slice(0, 10);
          if (px && (!date || pd < date)) { ref = (num(px.transfer) + num(px.sell)) / 2; refDate = pd || d; break; }
        } catch { break; }
      }
      return { ...r, buy: num(x.transfer), sell: num(x.sell), date, time: String(j.UpdatedDate || '').slice(11, 16), ref, refDate, note: 'Mua = mua chuyển khoản ' + x.transfer + ', tiền mặt ' + x.cash };
    } },
  { id: 'la', name: 'BCEL', kind: 'Ngân hàng thương mại', tz: 'Asia/Vientiane', method: 'Đọc trang web',
    url: () => 'https://www.bcel.com.la/bcel/home.html',
    async read(u) {
      const r = await get(u), t = text(r.txt);
      const m = t.match(/USD\s+USD\s+([\d,.]+)\s+([\d,.]+)/) || t.match(/\bUSD\b[^\d]{0,30}([\d,]{5,})\s+([\d,]{5,})/);
      if (!m) throw new Stop(t.length < 1500 ? 'browser' : 'format', t.length < 1500 ? 'Trang chỉ hiện số sau khi chạy JavaScript' : 'Không tìm thấy dòng USD trên trang', r.http);
      const d = t.match(/(20\d\d-\d\d-\d\d)/);
      return { ...r, buy: num(m[1]), sell: num(m[2]), date: d ? d[1] : null };
    } },
  { id: 'pe', name: 'SUNAT', kind: 'Cơ quan thuế', tz: 'America/Lima', method: 'Tệp văn bản công khai',
    url: () => 'https://www.sunat.gob.pe/a/txt/tipoCambio.txt',
    async read(u) {
      const r = await get(u), m = r.txt.match(/(\d{2})\/(\d{2})\/(\d{4})\|([\d.]+)\|([\d.]+)/);
      if (!m) throw new Stop(/<html/i.test(r.txt) ? 'blocked' : 'format', /<html/i.test(r.txt) ? 'Trang trả về trang HTML thay vì số (có thể là chặn bot)' : 'Định dạng tệp đã đổi', r.http);
      return { ...r, buy: +m[4], sell: +m[5], date: `${m[3]}-${m[2]}-${m[1]}` };
    } },
  { id: 'bi', name: 'BRB', kind: 'Ngân hàng trung ương', tz: 'Africa/Bujumbura', method: 'File PDF hằng ngày',
    url: () => 'https://www.brb.bi/',
    async read(u) {
      const { m, url, robots, http } = await pdfFrom(u, /cours|change|taux|exchange/i);
      return { http, robots, buy: m[1], sell: m[3] ?? m[2], url, note: 'Đọc từ file PDF' };
    } },
  { id: 'tz', name: 'NMB', kind: 'Ngân hàng thương mại', tz: 'Africa/Dar_es_Salaam', method: 'Đọc trang web',
    url: () => 'https://www.nmbbank.co.tz/',
    async read(u) {
      const r = await get(u), t = text(r.txt), m = t.match(/USD\s*:?\s*Buy\s*([\d,.]+)\s*-?\s*Sell\s*([\d,.]+)/i);
      if (!m) throw new Stop(t.length < 1500 ? 'browser' : 'format', t.length < 1500 ? 'Trang chỉ hiện số sau khi chạy JavaScript' : 'Không tìm thấy dòng USD trên trang', r.http);
      return { ...r, buy: num(m[1]), sell: num(m[2]), date: null, note: 'Trang không ghi ngày, coi là giá đang niêm yết' };
    } },
  { id: 'ht', name: 'Unibank', kind: 'Ngân hàng thương mại', tz: 'America/Port-au-Prince', method: 'Đọc trang web',
    url: () => 'https://www.unibankhaiti.com/',
    async read(u) {
      const r = await get(u), t = text(r.txt);
      const b = t.match(/(?:Purchase|Achat)[^\d]{0,80}?HTG\s*([\d.,]+)/i), s = t.match(/(?:Sale|Vente)[^\d]{0,80}?HTG\s*([\d.,]+)/i);
      if (!b || !s) throw new Stop('browser', 'Trang chỉ hiện tỷ giá sau khi trình duyệt chạy JavaScript; cần trình duyệt không đầu để đọc', r.http);
      const ref = t.match(/BRH reference rate\s*:?\s*([\d.,]+)/i);
      return { ...r, buy: num(b[1]), sell: num(s[1]), date: null, note: ref ? 'Tỷ giá tham chiếu BRH ' + ref[1] : '' };
    } },
  { id: 'mz', name: 'Banco de Moçambique', kind: 'Ngân hàng trung ương', tz: 'Africa/Maputo', method: 'File PDF (3 lần/ngày)',
    url: () => 'https://www.bancomoc.mz/pt/',
    async read(u) {
      const { m, url, robots, http } = await pdfFrom(u, /c[aâ]mbio|cambial|mercado|taxa|referencia/i);
      return { http, robots, buy: m[1], sell: m[3] ?? m[2], url, note: 'Đọc từ file PDF' };
    } },
  { id: 'mm', name: 'NH Trung ương Myanmar', kind: 'Ngân hàng trung ương', tz: 'Asia/Yangon', method: 'File máy đọc (JSON)',
    url: () => 'https://forex.cbm.gov.mm/api/latest',
    async read(u) {
      const r = await get(u); let j; try { j = JSON.parse(r.txt); } catch { throw new Stop('format', 'Không phải JSON', r.http); }
      const v = num(j.rates?.USD); if (v == null) throw new Stop('format', 'Không có giá USD', r.http);
      const d = j.timestamp ? new Date(+j.timestamp * 1000) : null;
      const date = d ? isoLocal('Asia/Yangon', d) : null;
      let ref = null, refDate = null;
      for (const pd of prevDays('Asia/Yangon').filter(x => !date || x < date)) {
        try {
          const p = await get('https://forex.cbm.gov.mm/api/history/' + pd.split('-').reverse().join('-')); const pv = num(JSON.parse(p.txt).rates?.USD);
          if (pv != null) { ref = pv; refDate = pd; break; }
        } catch (e) { if (!(e instanceof SyntaxError)) break; }
      }
      return { ...r, buy: v, sell: v, date, ref, refDate, note: 'Một giá tham chiếu' };
    } },
  { id: 'do', name: 'Banco Central RD', kind: 'Ngân hàng trung ương', tz: 'America/Santo_Domingo', method: 'Đọc trang web',
    url: () => 'https://www.bancentral.gov.do/',
    async read(u) {
      const r = await get(u), t = text(r.txt), m = t.match(/Compra\s*\$?\s*([\d.,]+)\s*Venta\s*\$?\s*([\d.,]+)/i);
      if (!m) throw new Stop(t.length < 1500 ? 'browser' : 'format', t.length < 1500 ? 'Trang chỉ hiện số sau khi chạy JavaScript' : 'Không tìm thấy Compra/Venta trên trang', r.http);
      const d = t.match(/Tipo de cambio\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/i);
      const mo = d && MON[d[2].toLowerCase()];
      return { ...r, buy: num(m[1]), sell: num(m[2]), date: mo ? `${d[3]}-${p2(mo)}-${p2(d[1])}` : null };
    } },
];

async function readOne(s) {
  const t0 = Date.now(), u = s.url();
  const base = { id: s.id, name: s.name, kind: s.kind, method: s.method, url: u, readAt: new Date().toISOString() };
  try {
    const r = await s.read(u);
    if (r.buy == null || r.sell == null || !(r.buy > 0)) throw new Stop('format', 'Số đọc được không hợp lệ', r.http);
    const today = isoLocal(s.tz);
    const stale = r.date && r.date < today;
    return { ...base, url: r.url || u, status: stale ? 'stale' : 'ok', reason: stale ? 'Nguồn chưa có số ngày ' + today.split('-').reverse().join('/') + ', đang hiện số ngày ' + r.date.split('-').reverse().join('/') : '',
      buy: r.buy, sell: r.sell, mid: (r.buy + r.sell) / 2, ref: r.ref ?? null, refDate: r.refDate ?? null, srcDate: r.date || null, srcTime: r.time || null, note: r.note || '', robots: r.robots, http: r.http, ms: Date.now() - t0 };
  } catch (e) {
    return { ...base, status: e instanceof Stop ? e.status : 'error', reason: e instanceof Stop ? e.message : 'Lỗi khi đọc: ' + e.message, http: e.http || null, ms: Date.now() - t0 };
  }
}

export default async function handler(req, res) {
  const results = await Promise.all(SRC.map(readOne));
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=300');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(200).json({ readAt: new Date().toISOString(), cacheSeconds: 600, bot: UA, stored: false, results });
}
