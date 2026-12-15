// Cổng HTTP của ứng dụng: xử lý mọi yêu cầu /api/*. Kiểm tra đăng nhập, quyền, chống giả mạo yêu cầu, rồi gọi route của module.
// Dùng chung cho hàm Vercel (api/index.js), máy chủ chạy thử (dev.ts) và kiểm thử.
import { one } from '../kernel/db/database.js';
import { migrationFiles } from '../kernel/db/migrator.js';
import { timing, type RequestTiming } from '../kernel/db/timing.js';
import { HttpError } from '../kernel/http/errors.js';
import { readBody, send, type Req, type Res } from '../kernel/http/io.js';
import { Router, type HttpContext, type HttpReply } from '../kernel/http/router.js';
import { ROLES, can } from '../../shared/contracts/auth.js';
import { container } from './container.js';

const app = container();
const router = new Router(app.routes);

// Mỗi lần hàm khởi động mới: kiểm tra nhanh bằng MỘT câu (đủ migration, đã có danh mục, tham số, quản trị) rồi chạy ngay.
// Chỉ khi thiếu gì (CSDL mới, có migration mới, chưa có tài khoản quản trị) mới chạy migrate và seed đầy đủ, có khoá.
async function quickReady() {
  const r = (await one(app.db, `select (select coalesce(json_agg(name), '[]') from schema_migration) as done,
    exists(select 1 from market) as seeded, (select count(*)::int from setting where key in ('params', 'thr')) as settings,
    exists(select 1 from app_user where role = 'admin') as admin`))!;
  const done = new Set<string>(typeof r.done === 'string' ? JSON.parse(r.done) : r.done);
  const needAdmin = !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) && !r.admin;
  const missing = migrationFiles().filter(f => !done.has(f));
  const why = [missing.length && 'migration ' + missing.join(','), !r.seeded && 'danh mục', r.settings !== 2 && 'tham số', needAdmin && 'tài khoản quản trị'].filter(Boolean);
  if (why.length) console.log('[ready] chạy migrate và seed đầy đủ vì thiếu:', why.join('; '));
  return !why.length;
}
let ready: Promise<void> | null = null;
export const ensureReady = (): Promise<void> => {
  if (!ready) ready = (async () => {
    if (await quickReady().catch(e => { console.log('[ready] kiểm tra nhanh lỗi, chạy đầy đủ:', e.message); return false; })) return;
    await app.migrator.migrate();
    await app.seed();
  })().catch(e => { ready = null; throw e; });
  return ready;
};

const PUBLIC = new Set(['public', 'cron']);

// Server-Timing cho từng yêu cầu: xem trong DevTools › Network › Timing, và một dòng [timing] trong nhật ký hàm Vercel.
let coldStart = true;
const f1 = (x: number) => Math.round(x * 10) / 10;
function serverTiming(st: RequestTiming, t0: number) {
  const total = performance.now() - t0;
  const parts = Object.entries(st.ph).map(([k, v]) => `${k};dur=${f1(v)}`);
  // tiêu đề HTTP chỉ nhận ký tự ASCII: n = số câu truy vấn, min = câu nhanh nhất (ms) ≈ độ trễ mạng tới CSDL
  parts.push(`db;dur=${f1(st.db)};desc="n=${st.n} min=${st.n ? f1(st.min) : 0}"`, `total;dur=${f1(total)}`);
  if (st.cold) parts.push('cold;desc="cold start"');
  return { header: parts.join(', '), total };
}

export interface HandleOptions { waitUntil?: (p: Promise<unknown>) => void }

export function handle(req: Req, res: Res, opts?: HandleOptions) {
  const st: RequestTiming = { n: 0, db: 0, min: Infinity, ph: {}, cold: coldStart };
  coldStart = false;
  return timing.run(st, () => handleTimed(req, res, opts || {}, st));
}

async function handleTimed(req: Req, res: Res, { waitUntil }: HandleOptions, st: RequestTiming) {
  const t0 = performance.now();
  const phase = async <T>(name: string, p: Promise<T>): Promise<T> => { const a = performance.now(); try { return await p; } finally { st.ph[name] = (st.ph[name] || 0) + performance.now() - a; } };
  const finish = (status: number) => {
    const { header, total } = serverTiming(st, t0);
    if (!res.headersSent) res.setHeader('server-timing', header);
    if (process.env.VERCEL || process.env.LOG_TIMING) console.log(`[timing] ${method} ${path} ${status} total=${f1(total)}ms ${Object.entries(st.ph).map(([k, v]) => `${k}=${f1(v)}`).join(' ')} db=${f1(st.db)}ms n=${st.n} min=${st.n ? f1(st.min) : 0}${st.cold ? ' cold' : ''}`);
  };
  const url = new URL(req.url || '/', 'http://x');
  // Vercel chuyển /api/<đường dẫn> thành /api/index?p=<đường dẫn> (xem vercel.json)
  const path = (url.searchParams.get('p') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  const method = req.method === 'HEAD' ? 'GET' : String(req.method);
  const secure = String(req.headers['x-forwarded-proto'] || '').includes('https');
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || null;
  try {
    if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL && process.env.VERCEL) throw new HttpError(503, 'Hệ thống chưa được nối cơ sở dữ liệu. Liên hệ bộ phận kỹ thuật.');
    await phase('ready', ensureReady());
    const { route: r, params } = router.match(method, path);
    // Yêu cầu làm thay đổi dữ liệu phải có tiêu đề riêng của ứng dụng (trang khác không gửi được kèm cookie)
    if (method !== 'GET' && r.access !== 'cron' && req.headers['x-requested-with'] !== 'tygia') throw new HttpError(403, 'Yêu cầu không hợp lệ');
    const user = PUBLIC.has(r.access) ? null : await phase('auth', app.authenticate(req));
    if (!PUBLIC.has(r.access)) {
      if (!user) throw new HttpError(401, 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại');
      if (user.must_change && r.access !== 'self') throw new HttpError(403, 'Cần đổi mật khẩu trước khi dùng hệ thống', { mustChange: true });
      if (r.access !== 'self' && !can(user.role, r.access as any)) throw new HttpError(403, `Vai trò ${ROLES[user.role]} không có quyền thao tác này`);
    }
    const body = method === 'GET' ? {} : await readBody(req);
    const ctx: HttpContext = { req, res, user, params, query: Object.fromEntries(url.searchParams), body, ip, secure, waitUntil: waitUntil || (p => { p.catch(() => {}); }) };
    const out = await phase('app', r.handler(ctx));
    if (res.writableEnded) return;
    // dữ liệu trả thẳng (200), hoặc { status, body, headers } do reply() tạo
    const o = out as Partial<HttpReply> | null | undefined;
    const status = o?.status || 200;
    finish(status);
    send(res, status, o?.body ?? out ?? {}, o?.headers || {});
  } catch (e: any) {
    finish(e instanceof HttpError ? e.status : 500);
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error('[api]', method, path, e);
    send(res, 500, { error: 'Lỗi hệ thống, đã ghi lại để bộ phận kỹ thuật xử lý' });
  }
}
