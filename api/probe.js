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
  nmbr: 'https://www.nmbbank.co.tz/treasury/foreign-exchange/nmb-daily-exchange-rates',
  bdmapi: 'https://www.bancomoc.mz/bmapi/exchangerates',
  brbprev: 'https://www.brb.bi/node/4289',
  brbrob: 'https://www.brb.bi/robots.txt', bdmrob: 'https://www.bancomoc.mz/robots.txt', nmbrob: 'https://www.nmbbank.co.tz/robots.txt',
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
  else if (q === 'bdmapi') { const r = await get(FIXED.bdmapi); out = { s: r.s, e: r.e, ct: r.h?.['content-type'], body: r.t.slice(0, 4000) }; }
  else if (q === 'brbprev') { const r = await get(FIXED.brbprev); const i = r.t.search(/USD/); out = { s: r.s, pdf: [...r.t.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => /pdf|files/i.test(h)), around: around(r.t, /USD|Cours de change du/i, 300, 6) }; }
  else if (q === 'rob') { for (const k of ['brbrob', 'bdmrob', 'nmbrob']) { const r = await get(FIXED[k]); out[k] = { s: r.s, t: r.t.slice(0, 1500) }; } }
  else if (q === 'nmbr') {
    const r = await fetch(FIXED.digi, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10000) });
    const pem = new X509Certificate(Buffer.from(await r.arrayBuffer())).toString();
    const h = await getCa(FIXED.nmbr, [...tls.rootCertificates, pem]);
    out = { s: h.s, e: h.e, len: h.t.length, hits: around(h.t.replace(/<script[\s\S]*?<\/script>/gi, ''), /USD/, 600, 6), tables: (h.t.match(/<table/g) || []).length };
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(out);
}
