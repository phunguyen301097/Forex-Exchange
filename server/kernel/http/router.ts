// Bộ định tuyến tối giản: mỗi module khai báo danh sách route (phương thức, đường dẫn kiểu "users/:id", quyền, hàm xử lý).
import type { Permission, Role } from '../../../shared/contracts/auth.js';
import { HttpError } from './errors.js';
import type { Req, Res } from './io.js';

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
/** public: không cần đăng nhập; cron: khoá CRON_SECRET; self: chỉ cần đăng nhập (kể cả khi phải đổi mật khẩu). */
export type Access = 'public' | 'cron' | 'self' | Permission;

/** Người đang đăng nhập, do module identity nạp từ cookie phiên. */
export interface CurrentUser {
  id: number;
  email: string;
  name: string;
  unit: string;
  role: Role;
  must_change: boolean;
  active: boolean;
  token_hash: string;
}

export interface HttpContext {
  req: Req;
  res: Res;
  user: CurrentUser | null;
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
  ip: string | null;
  secure: boolean;
  waitUntil: (p: Promise<unknown>) => void;
}
/** Kết quả trả về: dữ liệu (mặc định 200) hoặc { status, body, headers }. */
export interface HttpReply { status?: number; body: unknown; headers?: Record<string, string> }
export type Handler = (ctx: HttpContext) => Promise<unknown>;
/** Ngữ cảnh đã đăng nhập: route có quyền khác public/cron luôn có user. */
export type AuthedContext = HttpContext & { user: CurrentUser };

export interface Route { method: Method; path: string; access: Access; handler: Handler }
export const route = <A extends Access>(method: Method, path: string, access: A,
  handler: (ctx: A extends 'public' | 'cron' ? HttpContext : AuthedContext) => Promise<unknown>): Route =>
  ({ method, path, access, handler: handler as Handler });

export const reply = (body: unknown, headers?: Record<string, string>, status?: number): HttpReply => ({ body, headers, status });

interface Compiled extends Route { re: RegExp; keys: string[] }
export class Router {
  private readonly table: Compiled[];
  constructor(routes: Route[]) {
    this.table = routes.map(r => {
      const keys: string[] = [];
      const re = new RegExp('^' + r.path.split('/').map(p => (p.startsWith(':') ? (keys.push(p.slice(1)), '([^/]+)') : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '$');
      return { ...r, re, keys };
    });
  }
  match(method: string, path: string): { route: Route; params: Record<string, string> } {
    let pathOk = false;
    for (const r of this.table) {
      const m = r.re.exec(path);
      if (!m) continue;
      pathOk = true;
      if (r.method !== method) continue;
      return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    if (pathOk) throw new HttpError(405, 'Phương thức không hỗ trợ');
    throw new HttpError(404, 'Không có đường dẫn này');
  }
}
export type { Req, Res };
