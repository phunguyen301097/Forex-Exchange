// Quy tắc nghiệp vụ về người dùng: chính sách mật khẩu, thông tin trả về giao diện.
import type { Me, Role } from '../../../../shared/contracts/auth.js';

export interface UserRecord {
  id: number;
  email: string;
  name: string;
  unit: string;
  role: Role;
  pw_hash: string | null;
  must_change: boolean;
  active: boolean;
  failed_count: number;
  locked_until: string | null;
  last_login: string | null;
  created_at: string;
}

export function passwordProblem(pw: unknown, minLen: number): string | null {
  if (typeof pw !== 'string' || pw.length < minLen) return `Mật khẩu cần ít nhất ${minLen} ký tự`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số';
  return null;
}

export const meOf = (u: Pick<UserRecord, 'id' | 'name' | 'email' | 'unit' | 'role' | 'must_change'>): Me =>
  ({ id: u.id, name: u.name, email: u.email, unit: u.unit, role: u.role, mustChange: !!u.must_change });

export { EMAIL } from '../../../../shared/contracts/schema-kit.js';
