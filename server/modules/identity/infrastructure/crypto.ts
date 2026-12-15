// Băm mật khẩu (scrypt có salt), sinh mã phiên và mật khẩu tạm.
import { scrypt as _scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(_scrypt) as (pw: string | Buffer, salt: Buffer, len: number, opt: object) => Promise<Buffer>;

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [alg, n, s, k] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(k, 'base64');
  const got = await scrypt(pw, Buffer.from(s, 'base64'), want.length, { N: Number(n), r: 8, p: 1 });
  return want.length === got.length && timingSafeEqual(want, got);
}
// Mật khẩu tạm cho tài khoản mới hoặc khi quản trị đặt lại: dễ đọc, đủ mạnh, bắt buộc đổi ở lần đăng nhập đầu.
export function tempPassword() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const b = randomBytes(14);
  let s = '';
  for (const x of b) s += A[x % A.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + '7';
}
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
