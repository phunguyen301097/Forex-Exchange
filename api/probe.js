// Tạm thời: dò cấu trúc 4 nguồn chưa đọc được. Chỉ đọc địa chỉ cố định, không nhận địa chỉ từ người gọi. Sẽ xoá sau khi dò xong.
import tls from 'node:tls';
const UA = 'VTG-TyGia-Demo/0.1 (+https://forex-exchange-sable.vercel.app; bot doc thu ty gia, tan suat thap)';
const FIXED = {
  ub: 'https://www.unibankhaiti.com/',
  brb: 'https://www.brb.bi/',
  bdm: 'https://www.bancomoc.mz/pt/',
  bdm2: 'https://www.bancomoc.mz/pt/mercados/',
};
async function get(u) {
  try { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12000) }); return { s: r.status, t: await r.text() }; }
  catch (e) { return { s: 0, t: '', e: String(e.cause?.code || e.message) }; }
}
const around = (t, re, n = 220, max = 12) => { const out = []; let m; const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); while ((m = g.exec(t)) && out.length < max) out.push(t.slice(Math.max(0, m.index - n), m.index + n).replace(/\s+/g, ' ')); return out; };
function chain(host) {
  return new Promise(res => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false }, () => {
      let c = s.getPeerCertificate(true); const out = []; const seen = new Set();
      while (c && !seen.has(c.fingerprint256)) { seen.add(c.fingerprint256); out.push({ subject: c.subject, issuer: c.issuer, valid_to: c.valid_to, aia: c.infoAccess }); c = c.issuerCertificate; }
      res({ authorized: s.authorized, err: s.authorizationError, chain: out }); s.end();
    });
    s.on('error', e => res({ e: e.code || e.message })); s.setTimeout(10000, () => { s.destroy(); res({ e: 'timeout' }); });
  });
}
export default async function handler(req, res) {
  const q = String(req.query.k || '');
  let out = {};
  if (q === 'ub') { const r = await get(FIXED.ub); out = { s: r.s, len: r.t.length, scripts: [...r.t.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]), hits: around(r.t, /admin-ajax|wp-json|taux|exchange|129|rate|purchase|achat/i, 200, 25) }; }
  else if (q === 'ubjs') { const r = await get(FIXED.ub); const srcs = [...r.t.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]).filter(s => /unibankhaiti\.com/.test(s) && /theme|custom|main|app|script/i.test(s)); out = {}; for (const s of srcs.slice(0, 8)) { const j = await get(s); out[s] = around(j.t, /ajax|json|taux|rate|exchange|fetch\(|\$\.get|\$\.post/i, 160, 10); } }
  else if (q === 'brb' || q === 'bdm' || q === 'bdm2') { const r = await get(FIXED[q]); out = { s: r.s, e: r.e, len: r.t.length, links: [...new Set([...r.t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => /cours|change|taux|c[aâ]mbio|cambial|mercad|pdf|exchange|rate|indicador/i.test(h)))].slice(0, 60), hits: around(r.t, /cours de change|taux de change|USD|c[aâ]mbio/i, 150, 10) }; }
  else if (q === 'nmb') out = await chain('www.nmbbank.co.tz');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
