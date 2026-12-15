// Tạm thời: dò cấu trúc 4 nguồn chưa đọc được. Chỉ đọc địa chỉ cố định, không nhận địa chỉ từ người gọi. Sẽ xoá sau khi dò xong.
import tls from 'node:tls';
import https from 'node:https';
import { X509Certificate } from 'node:crypto';
const UA = 'VTG-TyGia-Demo/0.1 (+https://forex-exchange-sable.vercel.app; bot doc thu ty gia, tan suat thap)';
const FIXED = {
  brb: 'https://www.brb.bi/',
  bdm: 'https://www.bancomoc.mz/pt/',
  digi: 'http://cacerts.digicert.com/DigiCertGlobalG2TLSRSASHA2562020CA1-1.crt',
  nmb: 'https://www.nmbbank.co.tz/',
};
async function get(u) {
  try { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12000) }); return { s: r.status, t: await r.text(), h: Object.fromEntries(r.headers) }; }
  catch (e) { return { s: 0, t: '', e: String(e.cause?.code || e.message) }; }
}
const around = (t, re, n = 220, max = 12) => { const out = []; let m; const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); while ((m = g.exec(t)) && out.length < max) out.push(t.slice(Math.max(0, m.index - n), m.index + n).replace(/\s+/g, ' ')); return out; };
function getCa(u, ca) {
  return new Promise(res => {
    const rq = https.get(u, { headers: { 'user-agent': UA }, ca, timeout: 12000 }, r => { let d = ''; r.setEncoding('utf8'); r.on('data', c => d += c); r.on('end', () => res({ s: r.statusCode, t: d, loc: r.headers.location })); });
    rq.on('error', e => res({ s: 0, t: '', e: e.code || e.message })); rq.on('timeout', () => { rq.destroy(); res({ s: 0, t: '', e: 'timeout' }); });
  });
}
export default async function handler(req, res) {
  const q = String(req.query.k || '');
  let out = {};
  if (q === 'brbraw') { const r = await get(FIXED.brb); const i = r.t.search(/Taux de change du jour/i); out = { s: r.s, i, html: i < 0 ? '' : r.t.slice(i, i + 6000) }; }
  else if (q === 'bdmjs') {
    const r = await get(FIXED.bdm);
    const srcs = [...r.t.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => new URL(m[1], FIXED.bdm).href).filter(s => /bancomoc\.mz/.test(s));
    out = { s: r.s, len: r.t.length, srcs, inline: around(r.t, /c[aâ]mbio|taxa|fetch\(|ajax|api\/|json|USD/i, 200, 20), js: {} };
    for (const s of srcs.slice(0, 12)) { const j = await get(s); out.js[s] = { len: j.t.length, hits: around(j.t, /fetch\(|ajax|api\/|\.json|c[aâ]mbio|taxa|exchange|USD/i, 160, 8) }; }
  }
  else if (q === 'nmb2') {
    const r = await fetch(FIXED.digi, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10000) });
    const der = Buffer.from(await r.arrayBuffer()); const x = new X509Certificate(der);
    const pem = x.toString();
    const h = await getCa(FIXED.nmb, [...tls.rootCertificates, pem]);
    out = { cert: { s: r.status, subject: x.subject, issuer: x.issuer, validTo: x.validTo, fp: x.fingerprint256 }, page: { s: h.s, e: h.e, loc: h.loc, len: h.t.length, hits: around(h.t, /USD|exchange|forex|rate/i, 200, 15), links: [...new Set([...h.t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(x => /forex|exchange|rate|fx/i.test(x)))].slice(0, 30) } };
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
