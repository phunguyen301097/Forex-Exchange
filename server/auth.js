// Đăng nhập, phiên làm việc, phân quyền và nhật ký thao tác.
import { scrypt as _scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { q, one } from './db.js';

const scrypt = promisify(_scrypt);
const COOKIE = 'tg_sid';

export const ROLES = { viewer: 'Người xem', cv: 'Chuyên viên P.ĐTTC', admin: 'Quản trị P.KTCN' };

// Ma trận quyền (TN15): mỗi quyền là một khoá; máy chủ kiểm tra trên từng API, giao diện chỉ ẩn/khoá nút.
export const PERMS = {
  view: ['viewer', 'cv', 'admin'],
  export: ['viewer', 'cv', 'admin'],
  editRates: ['cv'], // nhập tay, sửa số liệu, đóng cảnh báo
  plan: ['cv'], // tạo và ban hành kế hoạch
  forecast: ['cv'], // chạy dự báo, chốt kế hoạch dự báo
  config: ['admin'], // nguồn, lịch chạy, ngưỡng, tham số
  users: ['admin'],
  audit: ['admin'], // xem nhật ký, nạp dữ liệu lịch sử, xem bot
};
export const can = (user, perm) => !!user && PERMS[perm].includes(user.role);

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  if (!stored) return false;
  const [alg, n, s, k] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(k, 'base64');
  const got = await scrypt(pw, Buffer.from(s, 'base64'), want.length, { N: Number(n), r: 8, p: 1 });
  return want.length === got.length && timingSafeEqual(want, got);
}
export function passwordProblem(pw, minLen) {
  if (typeof pw !== 'string' || pw.length < minLen) return `Mật khẩu cần ít nhất ${minLen} ký tự`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số';
  return null;
}
// Mật khẩu tạm cho tài khoản mới hoặc khi quản trị đặt lại: dễ đọc, đủ mạnh, bắt buộc đổi ở lần đăng nhập đầu.
export function tempPassword() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const b = randomBytes(14); let s = '';
  for (const x of b) s += A[x % A.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + '7';
}

const sha = s => createHash('sha256').update(s).digest('hex');

export function parseCookies(h = '') {
  const o = {};
  for (const p of h.split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }
  return o;
}

export async function createSession(userId, hours, meta = {}) {
  const token = randomBytes(32).toString('base64url');
  await q(`insert into user_session(token_hash, user_id, expires_at, ip, ua) values ($1, $2, now() + ($3 || ' hours')::interval, $4, $5)`,
    [sha(token), userId, String(hours), meta.ip || null, (meta.ua || '').slice(0, 200)]);
  await q(`delete from user_session where expires_at < now()`);
  return token;
}
export const sessionCookie = (token, hours, secure) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(hours * 3600)}${secure ? '; Secure' : ''}`;
export const clearCookie = secure => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;

export async function userFromRequest(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const u = await one(`select u.id, u.email, u.name, u.unit, u.role, u.must_change, u.active, s.token_hash
    from user_session s join app_user u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`, [sha(token)]);
  if (!u || !u.active) return null;
  return u;
}
export async function destroySession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) await q('delete from user_session where token_hash = $1', [sha(token)]);
}

// Ghi nhật ký thao tác. type theo danh mục: Đăng nhập, Sửa số liệu, Kế hoạch, Dự báo, Cảnh báo, Cấu hình, Người dùng, Dữ liệu, Xuất file.
export async function audit(user, type, action, detail = null, ip = null, exec = q) {
  await exec(`insert into audit_log(user_id, user_name, type, action, detail, ip) values ($1, $2, $3, $4, $5::text::jsonb, $6)`,
    [user?.id || null, user?.name || 'Hệ thống', type, action, detail == null ? null : JSON.stringify(detail), ip]);
}
