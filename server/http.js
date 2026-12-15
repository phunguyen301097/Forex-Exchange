// Bộ định tuyến HTTP tối giản dùng chung cho hàm Vercel (api/index.js) và máy chủ chạy thử (server/dev.js).
export class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
export const bad = msg => new HttpError(400, msg);

export async function readBody(req, limit = 6 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn'); chunks.push(c); }
  const s = Buffer.concat(chunks).toString('utf8');
  if (!s) return {};
  try { return JSON.parse(s); } catch { throw bad('Dữ liệu gửi lên không phải JSON'); }
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

// Định nghĩa đường dẫn kiểu "users/:id"
export function compile(routes) {
  return routes.map(([method, pattern, perm, handler]) => {
    const keys = [];
    const re = new RegExp('^' + pattern.split('/').map(p => (p.startsWith(':') ? (keys.push(p.slice(1)), '([^/]+)') : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '$');
    return { method, re, keys, perm, handler, pattern };
  });
}
export function match(table, method, path) {
  let pathOk = false;
  for (const r of table) {
    const m = r.re.exec(path);
    if (!m) continue;
    pathOk = true;
    if (r.method !== method) continue;
    return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  if (pathOk) throw new HttpError(405, 'Phương thức không hỗ trợ');
  throw new HttpError(404, 'Không có đường dẫn này');
}
