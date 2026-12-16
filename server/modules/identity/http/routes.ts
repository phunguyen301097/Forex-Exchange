import { route, reply, type Req } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { LoginInput, ChangePasswordInput, CreateUserInput, UpdateUserInput, idParam } from '../../../../shared/contracts/inputs.js';
import type { AuthCommands } from '../application/auth.commands.js';
import type { UserCommands } from '../application/users.commands.js';
import type { UserQueries } from '../application/users.queries.js';
import { meOf } from '../domain/user.js';

const COOKIE = 'tg_sid';

export function parseCookies(h = '') {
  const o: Record<string, string> = {};
  for (const p of h.split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }
  return o;
}
export const tokenOf = (req: Req) => parseCookies(req.headers.cookie as string | undefined)[COOKIE];
const sessionCookie = (token: string, hours: number, secure: boolean) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(hours * 3600)}${secure ? '; Secure' : ''}`;
const clearCookie = (secure: boolean) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;

export const authRoutes = (auth: AuthCommands, q: UserQueries) => [
  route('POST', 'auth/login', 'public', async ({ body, ip, req, secure }) => {
    const r = await auth.login(parse(LoginInput, body), ip, String(req.headers['user-agent'] || ''));
    return reply({ me: r.me }, { 'set-cookie': sessionCookie(r.token, r.hours, secure) });
  }),
  route('POST', 'auth/logout', 'public', async ({ req, secure, ip }) => {
    await auth.logout(tokenOf(req), ip);
    return reply({ ok: true }, { 'set-cookie': clearCookie(secure) });
  }),
  route('GET', 'auth/me', 'public', async ({ req }) => {
    const u = await q.userOfToken(tokenOf(req));
    return { me: u ? meOf(u) : null };
  }),
  route('POST', 'auth/password', 'self', ({ user, body, ip }) => auth.changePassword(user, parse(ChangePasswordInput, body), ip)),
];

export const userRoutes = (c: UserCommands, q: UserQueries) => [
  route('GET', 'admin/users', 'users', () => q.list()),
  route('POST', 'admin/users', 'users', ({ user, body, ip }) => c.create(user, parse(CreateUserInput, body), ip)),
  route('PUT', 'admin/users/:id', 'users', ({ user, params, body, ip }) => c.update(user, parse(idParam, params.id), parse(UpdateUserInput, body), ip)),
  route('POST', 'admin/users/:id/reset', 'users', ({ user, params, ip }) => c.resetPassword(user, parse(idParam, params.id), ip)),
];
