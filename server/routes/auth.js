import { q, one } from '../db.js';
import { verifyPassword, hashPassword, passwordProblem, createSession, sessionCookie, clearCookie, destroySession, audit, userFromRequest } from '../auth.js';
import { getSettings } from '../settings.js';
import { HttpError, bad } from '../http.js';

const meOf = u => ({ id: u.id, name: u.name, email: u.email, unit: u.unit, role: u.role, mustChange: !!u.must_change });

async function login({ body, ip, req, secure }) {
  const email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '');
  if (!email || !pw) throw bad('Nhập email và mật khẩu');
  const { params } = await getSettings();
  const A = params.auth;
  const u = await one(`select *, (locked_until is not null and locked_until > now()) as locked from app_user where email = $1`, [email]);
  const fail = 'Email hoặc mật khẩu không đúng';
  if (!u) { await audit(null, 'Đăng nhập', `Đăng nhập không thành công: ${email}`, null, ip); throw new HttpError(401, fail); }
  if (!u.active) { await audit(u, 'Đăng nhập', 'Đăng nhập bị từ chối: tài khoản đã khoá', null, ip); throw new HttpError(403, 'Tài khoản đã bị khoá. Liên hệ Quản trị P.KTCN.'); }
  if (u.locked) throw new HttpError(429, `Đăng nhập sai quá ${A.maxFailed} lần, thử lại sau ${A.lockMinutes} phút`);
  if (!(await verifyPassword(pw, u.pw_hash))) {
    const n = u.failed_count + 1, lock = n >= A.maxFailed;
    await q(`update app_user set failed_count = $2, locked_until = case when $3 then now() + ($4 || ' minutes')::interval else null end where id = $1`, [u.id, lock ? 0 : n, lock, String(A.lockMinutes)]);
    await audit(u, 'Đăng nhập', `Đăng nhập sai mật khẩu (lần ${n})`, null, ip);
    throw new HttpError(401, fail);
  }
  await q(`update app_user set failed_count = 0, locked_until = null, last_login = now() where id = $1`, [u.id]);
  const token = await createSession(u.id, A.sessionHours, { ip, ua: req.headers['user-agent'] });
  await audit(u, 'Đăng nhập', 'Đăng nhập', null, ip);
  return { body: { me: meOf(u) }, headers: { 'set-cookie': sessionCookie(token, A.sessionHours, secure) } };
}

async function logout({ req, secure, ip }) {
  const u = await userFromRequest(req);
  await destroySession(req);
  if (u) await audit(u, 'Đăng nhập', 'Đăng xuất', null, ip);
  return { body: { ok: true }, headers: { 'set-cookie': clearCookie(secure) } };
}

async function me({ req }) {
  const u = await userFromRequest(req);
  return { me: u ? meOf(u) : null };
}

async function changePassword({ user, body, ip }) {
  const { params } = await getSettings();
  const u = await one('select pw_hash from app_user where id = $1', [user.id]);
  if (!(await verifyPassword(String(body.current || ''), u.pw_hash))) throw bad('Mật khẩu hiện tại không đúng');
  const p = passwordProblem(body.next, params.auth.minPasswordLength);
  if (p) throw bad(p);
  if (body.next === body.current) throw bad('Mật khẩu mới phải khác mật khẩu cũ');
  await q(`update app_user set pw_hash = $2, must_change = false where id = $1`, [user.id, await hashPassword(body.next)]);
  // đăng xuất các phiên khác của chính người này
  await q(`delete from user_session where user_id = $1 and token_hash <> $2`, [user.id, user.token_hash]);
  await audit(user, 'Đăng nhập', 'Đổi mật khẩu', null, ip);
  return { ok: true, me: meOf({ ...user, must_change: false }) };
}

export default [
  ['POST', 'auth/login', 'public', login],
  ['POST', 'auth/logout', 'public', logout],
  ['GET', 'auth/me', 'public', me],
  ['POST', 'auth/password', 'self', changePassword],
];
