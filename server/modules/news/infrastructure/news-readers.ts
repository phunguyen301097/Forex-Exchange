// Bộ đọc tin tức tác động tỷ giá cho 9 thị trường. Adapter của module tin tức: use case chạy bot chỉ gọi readNews.
// Nguồn theo mục G5.5: GDELT DOC 2.0 (miễn phí, không cần tài khoản) và thông cáo của NHTW.
// Chỉ gọi các địa chỉ cố định bên dưới; người gọi chỉ chọn được số giờ nhìn lại (giới hạn 6–168).
// Tôn trọng robots.txt, tên bot rõ ràng; trang chặn bot hoặc đòi xác minh thì báo "bị chặn", không vượt.

const UA = `VTG-TyGia-Bot/1.0 (+${process.env.BOT_CONTACT_URL || 'https://forex-exchange-sable.vercel.app'}; bot doc tin tuc, tan suat thap)`;
const BOT = 'vtg-tygia-bot';
const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';

// Tên nước để lọc tin, nhiều thứ tiếng (tiêu đề giữ nguyên tiếng gốc). sc: tên nước nguồn mà GDELT trả về.
const MK = [
  { id: 'vn', q: 'vietnam', names: ['vietnam', 'việt nam', 'viet nam'], sc: ['vietnam'] },
  { id: 'la', q: 'laos', names: ['laos', 'lao pdr', 'lao ', 'ລາວ', 'kip'], sc: ['laos'] },
  { id: 'pe', q: 'peru', names: ['peru', 'perú', 'bcrp', 'sol peruano'], sc: ['peru'] },
  { id: 'bi', q: 'burundi', names: ['burundi', 'bujumbura', 'brb'], sc: ['burundi'] },
  { id: 'tz', q: 'tanzania', names: ['tanzania', 'bot ', 'shilling'], sc: ['tanzania'] },
  { id: 'ht', q: 'haiti', names: ['haiti', 'haïti', 'ayiti', 'gourde', 'brh'], sc: ['haiti'] },
  { id: 'mz', q: 'mozambique', names: ['mozambique', 'moçambique', 'mocambique', 'metical', 'bancomoc'], sc: ['mozambique'] },
  { id: 'mm', q: 'myanmar', names: ['myanmar', 'burma', 'kyat', ' မြန်မာ'], sc: ['burma', 'myanmar'] },
  { id: 'do', q: '"dominican republic"', names: ['dominican', 'dominicana', 'república dominicana', 'bcrd'], sc: ['dominican republic'] },
];
const TOPIC = ['"exchange rate"', '"central bank"', 'currency', '"interest rate"'];
// Gắn nhãn chủ đề bằng từ khóa đơn giản (giai đoạn sau mới dùng trợ lý AI phân loại sự kiện theo G6.4).
const TAGS = [
  ['Lãi suất', /interest rate|policy rate|taux directeur|tasa de (inter[eé]s|referencia)|taxa (de juro|mimo)|lãi suất|cbr\b/i],
  ['Tỷ giá', /exchange rate|currency|devalu|tipo de cambio|taux de change|câmbio|tỷ giá|kip|kyat|metical|gourde|shilling|dollar/i],
  ['Lạm phát', /inflation|inflación|inflação|lạm phát|cpi\b/i],
  ['Chính sách', /central bank|banque centrale|banco central|ngân hàng nhà nước|regulat|decree|policy/i],
];

// Trang chủ NHTW: chỉ kiểm tra có mở được không và có khai báo RSS không (thẻ rel="alternate").
const CB = [
  { id: 'vn', name: 'Ngân hàng Nhà nước', url: 'https://sbv.gov.vn/' },
  { id: 'la', name: 'Bank of the Lao PDR', url: 'https://www.bol.gov.la/' },
  { id: 'pe', name: 'BCRP', url: 'https://www.bcrp.gob.pe/' },
  { id: 'bi', name: 'BRB', url: 'https://www.brb.bi/' },
  { id: 'tz', name: 'Bank of Tanzania', url: 'https://www.bot.go.tz/' },
  { id: 'ht', name: 'BRH', url: 'https://www.brh.ht/' },
  { id: 'mz', name: 'Banco de Moçambique', url: 'https://www.bancomoc.mz/en/media/highlights/' },
  { id: 'mm', name: 'Central Bank of Myanmar', url: 'https://www.cbm.gov.mm/' },
  { id: 'do', name: 'Banco Central RD', url: 'https://www.bancentral.gov.do/' },
];

type Status = 'ok' | 'blocked' | 'error' | 'format';
class Stop extends Error { constructor(readonly status: Status, reason: string, readonly http?: number) { super(reason); } }
type RobotRule = [string, string];

const robotsCache = new Map<string, Promise<RobotRule[]>>();
async function robotsAllows(u: string) {
  const { origin, pathname } = new URL(u);
  if (!robotsCache.has(origin)) {
    robotsCache.set(origin, (async () => {
      try {
        const r = await fetch(origin + '/robots.txt', { headers: { 'user-agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(5000) });
        if (r.status !== 200) return [];
        const t = await r.text();
        return /<html/i.test(t.slice(0, 500)) ? [] : parseRobots(t);
      } catch { return []; }
    })());
  }
  const rules = (await robotsCache.get(origin))!;
  let best: RobotRule | null = null;
  for (const [type, p] of rules) if (p && pathname.startsWith(p) && (!best || p.length > best[1].length)) best = [type, p];
  return !best || best[0] === 'allow';
}
function parseRobots(t: string): RobotRule[] {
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

async function get(u: string, ms: number) {
  if (!(await robotsAllows(u))) throw new Stop('blocked', 'robots.txt của trang không cho bot đọc địa chỉ này');
  let r: Response;
  try { r = await fetch(u, { headers: { 'user-agent': UA, accept: 'application/json,text/html,*/*' }, signal: AbortSignal.timeout(ms) }); }
  catch (e: any) { throw new Stop('error', e.name === 'TimeoutError' ? `Quá ${ms / 1000} giây không phản hồi` : 'Không kết nối được (' + (e.cause?.code || e.message) + ')'); }
  if ([401, 403, 429, 451].includes(r.status)) throw new Stop('blocked', 'Trang từ chối bot (mã ' + r.status + ')', r.status);
  const txt = await r.text();
  if (/captcha|cf-challenge|challenge-platform|Attention Required|are you a robot/i.test(txt.slice(0, 20000))) throw new Stop('blocked', 'Trang đòi xác minh người dùng (captcha)', r.status);
  if (r.status >= 400) throw new Stop('error', 'Trang trả mã lỗi ' + r.status, r.status);
  return { txt, http: r.status, url: r.url };
}

const lc = (s: unknown) => String(s || '').toLowerCase();
interface GdeltArticle { title?: string; url?: string; domain?: string; language?: string; sourcecountry?: string; seendate?: string }
function marketOf(a: GdeltArticle) {
  const t = ' ' + lc(a.title) + ' ';
  const hit = MK.filter(m => m.names.some(n => t.includes(n)));
  if (hit.length === 1) return hit[0].id;
  if (hit.length > 1) { const byCountry = hit.find(m => m.sc.includes(lc(a.sourcecountry))); return (byCountry || hit[0]).id; }
  const sc = MK.find(m => m.sc.includes(lc(a.sourcecountry)));
  return sc ? sc.id : null;
}
// seendate của GDELT dạng 20261215T083000Z
const isoOf = (s?: string) => (s && /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.test(s) ? s.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z') : null);

/** Một tin đã gán thị trường. */
export interface NewsItem { m: string; title: string; url: string; domain?: string; lang?: string; country?: string; at: string | null; tags?: string[] }
async function readGdelt(hours: number) {
  const t0 = Date.now();
  const query = `(${MK.map(m => m.q).join(' OR ')}) (${TOPIC.join(' OR ')})`;
  const u = `${GDELT}?query=${encodeURIComponent(query)}&mode=artlist&format=json&maxrecords=150&sort=datedesc&timespan=${hours}h`;
  const base = { id: 'gdelt', name: 'GDELT DOC 2.0', url: u, readAt: new Date().toISOString() };
  try {
    const { txt, http } = await get(u, 22000);
    let j: { articles?: GdeltArticle[] }; try { j = JSON.parse(txt); } catch { throw new Stop('format', 'GDELT không trả JSON: ' + txt.slice(0, 160).replace(/\s+/g, ' '), http); }
    const seen = new Set<string>(); const items: NewsItem[] = [];
    for (const a of j.articles || []) {
      const m = marketOf(a); if (!m) continue;
      const key = lc(a.title).replace(/\W+/g, ' ').trim().slice(0, 90); // gộp bài trùng tiêu đề
      if (!key || seen.has(key)) continue; seen.add(key);
      items.push({ m, title: String(a.title), url: String(a.url), domain: a.domain, lang: a.language, country: a.sourcecountry, at: isoOf(a.seendate),
        tags: TAGS.filter(([, re]) => (re as RegExp).test(a.title || '')).map(([t]) => t as string) });
    }
    return { ...base, status: 'ok' as Status, reason: undefined as string | undefined, http: http as number | null, raw: (j.articles || []).length, items, ms: Date.now() - t0 };
  } catch (e: any) {
    return { ...base, status: (e instanceof Stop ? e.status : 'error') as Status, reason: String(e.message), http: (e.http || null) as number | null, raw: undefined as number | undefined, items: [] as NewsItem[], ms: Date.now() - t0 };
  }
}

const unx = (s?: string) => (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
function parseRss(x: string) {
  return [...x.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map(([b]) => {
    const tag = (n: string) => (b.match(new RegExp('<' + n + '[^>]*>([\\s\\S]*?)</' + n + '>', 'i')) || [])[1];
    const link = unx(tag('link')) || (b.match(/<link[^>]+href=["']([^"']+)/i) || [])[1] || '';
    const d = new Date(unx(tag('pubDate') || tag('updated') || tag('published') || tag('dc:date')));
    return { title: unx(tag('title')), url: /^https?:\/\//.test(link) ? link : '', at: isNaN(d.getTime()) ? null : d.toISOString() };
  }).filter(i => i.title);
}

async function probeCB(c: typeof CB[number]) {
  const t0 = Date.now();
  try {
    const { txt, http } = await get(c.url, 9000);
    const feeds = [...txt.matchAll(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/gi)].map(x => (x[0].match(/href=["']([^"']+)/i) || [])[1]).filter((f): f is string => !!f);
    const host = new URL(c.url).hostname.replace(/^www\./, '');
    const abs = feeds.map(f => { try { const x = new URL(f, c.url); x.protocol = 'https:'; return x; } catch { return null; } })
      .filter((x): x is URL => !!x && x.hostname.replace(/^www\./, '') === host).slice(0, 2).map(x => x.href); // chỉ đọc RSS cùng trang NHTW
    let items: (ReturnType<typeof parseRss>[number] & { m: string })[] = [], rssReason = '';
    if (abs[0]) {
      try { items = parseRss((await get(abs[0], 8000)).txt).slice(0, 15).map(it => ({ ...it, m: c.id })); }
      catch (e: any) { rssReason = 'Không đọc được RSS: ' + e.message; }
    }
    return { ...c, status: 'ok' as Status, reason: undefined as string | undefined, http: http as number | null, rss: abs.length > 0, feeds: abs, items, rssReason, ms: Date.now() - t0 };
  } catch (e: any) {
    return { ...c, status: (e instanceof Stop ? e.status : 'error') as Status, reason: String(e.message), http: (e.http || null) as number | null, rss: false, feeds: [] as string[], items: undefined, rssReason: undefined, ms: Date.now() - t0 };
  }
}

// Đọc tin GDELT và trang NHTW của các thị trường. hours: số giờ nhìn lại (6–168).
export async function readNews(hours: unknown) {
  const h = Math.min(168, Math.max(6, parseInt(String(hours), 10) || 72));
  const [gdelt, cb] = await Promise.all([readGdelt(h), Promise.all(CB.map(probeCB))]);
  return { readAt: new Date().toISOString(), hours: h, bot: UA, gdelt, cb };
}
export const NEWS_SOURCES = [{ id: 'gdelt', name: 'GDELT DOC 2.0' }, ...CB.map(c => ({ id: 'cb-' + c.id, name: c.name, url: c.url, m: c.id }))];
