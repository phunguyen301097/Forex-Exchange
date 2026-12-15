// Xử lý mọi yêu cầu /api/*: kiểm tra đăng nhập, quyền, chống giả mạo yêu cầu, rồi gọi đúng hàm.
import { migrate } from './db.js';
import { seed } from './seed.js';
import { userFromRequest, can, ROLES } from './auth.js';
import { HttpError, readBody, send, compile, match } from './http.js';
import authRoutes from './routes/auth.js';
import bizRoutes from './routes/biz.js';
import adminRoutes from './routes/admin.js';
import cronRoutes from './routes/cron.js';

const TABLE = compile([...authRoutes, ...cronRoutes, ...bizRoutes, ...adminRoutes]);

let ready = null;
export const ensureReady = () => {
  if (!ready) ready = (async () => { await migrate(); await seed(); })().catch(e => { ready = null; throw e; });
  return ready;
};

const PUBLIC = new Set(['public', 'cron']);

export async function handle(req, res, { waitUntil } = {}) {
  const url = new URL(req.url, 'http://x');
  // Vercel chuyển /api/<đường dẫn> thành /api/index?p=<đường dẫn> (xem vercel.json)
  const path = (url.searchParams.get('p') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https');
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || null;
  try {
    if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL && process.env.VERCEL) throw new HttpError(503, 'Hệ thống chưa được nối cơ sở dữ liệu. Liên hệ bộ phận kỹ thuật.');
    await ensureReady();
    const { r, params } = match(TABLE, method, path);
    // Yêu cầu làm thay đổi dữ liệu phải có tiêu đề riêng của ứng dụng (trang khác không gửi được kèm cookie)
    if (method !== 'GET' && r.perm !== 'cron' && req.headers['x-requested-with'] !== 'tygia') throw new HttpError(403, 'Yêu cầu không hợp lệ');
    const user = PUBLIC.has(r.perm) ? null : await userFromRequest(req);
    if (!PUBLIC.has(r.perm)) {
      if (!user) throw new HttpError(401, 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại');
      if (user.must_change && r.perm !== 'self') throw new HttpError(403, 'Cần đổi mật khẩu trước khi dùng hệ thống', { mustChange: true });
      if (r.perm !== 'self' && !can(user, r.perm)) throw new HttpError(403, `Vai trò ${ROLES[user.role]} không có quyền thao tác này`);
    }
    const body = method === 'GET' ? {} : await readBody(req);
    const ctx = { req, res, user, params, query: Object.fromEntries(url.searchParams), body, ip, secure, waitUntil: waitUntil || (p => p.catch(() => {})) };
    const out = await r.handler(ctx);
    if (res.writableEnded) return;
    send(res, out?.status || 200, out?.body ?? out ?? {}, out?.headers || {});
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error('[api]', method, path, e);
    send(res, 500, { error: 'Lỗi hệ thống, đã ghi lại để bộ phận kỹ thuật xử lý' });
  }
}
