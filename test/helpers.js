// Gọi thẳng bộ xử lý API (không mở cổng mạng), dùng PGlite trong bộ nhớ.
import { Readable } from 'node:stream';
import { handle } from '../server/main/http-app.js';
import { container } from '../server/main/container.js';

// PostgreSQL thật: mọi tệp kiểm thử dùng chung một CSDL, nên mỗi tệp bắt đầu từ CSDL trống (app tự migrate, seed ở lần gọi đầu),
// để tệp chạy sau không phụ thuộc dữ liệu tệp trước để lại (mật khẩu đã đổi, người dùng đã tạo).
// Chỉ xoá khi tên CSDL có chữ "test", tránh lỡ chạy vào CSDL thật. PGlite trong bộ nhớ thì mỗi tệp vốn đã có CSDL riêng.
if (process.env.DATABASE_URL) {
  const name = new URL(process.env.DATABASE_URL).pathname.slice(1);
  if (!/test/i.test(name)) throw new Error(`Từ chối chạy kiểm thử trên CSDL "${name}": tên CSDL kiểm thử phải có chữ "test"`);
  await container().db.exec('drop schema public cascade; create schema public;');
}

export async function call(method, path, { body, cookie, headers = {} } = {}) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  const req = Readable.from(payload ? [Buffer.from(payload)] : []);
  Object.assign(req, { method, url: '/api/' + path, headers: { 'x-requested-with': 'tygia', ...(cookie ? { cookie } : {}), ...headers }, socket: { remoteAddress: '127.0.0.1' } });
  const out = { status: 0, headers: {}, body: '' };
  const pending = [];
  const res = {
    statusCode: 200, writableEnded: false,
    setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
    end(b) { out.status = this.statusCode; out.body = b ? JSON.parse(b) : null; this.writableEnded = true; },
  };
  await handle(req, res, { waitUntil: p => pending.push(p.catch(() => {})) });
  await Promise.all(pending);
  return out;
}
export const cookieOf = r => String(r.headers['set-cookie'] || '').split(';')[0];
export async function login(email, password) {
  const r = await call('POST', 'auth/login', { body: { email, password } });
  if (r.status !== 200) throw new Error('login ' + r.status + ' ' + JSON.stringify(r.body));
  return cookieOf(r);
}
