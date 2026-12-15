// Gọi API máy chủ. Mọi yêu cầu kèm cookie phiên; yêu cầu ghi kèm tiêu đề riêng để máy chủ chống giả mạo.
// Kiểu trả về khai báo ở nơi gọi (get<RatesToday>(…)); dạng dữ liệu dùng chung nằm ở shared/contracts.

export interface ApiErrorBody { error?: string; [k: string]: unknown }
export class ApiError extends Error {
  status: number;
  body: ApiErrorBody;
  constructor(status: number, body: ApiErrorBody | null) { super(body?.error || 'Lỗi ' + status); this.status = status; this.body = body || {}; }
}

let onAuthLost: (() => void) | null = null;
export const setAuthLost = (f: (() => void) | null) => { onAuthLost = f; };

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
export async function api<T = any>(path: string, { method = 'GET', body }: { method?: Method; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api/' + path, {
      method, credentials: 'same-origin',
      headers: { accept: 'application/json', ...(method !== 'GET' ? { 'content-type': 'application/json', 'x-requested-with': 'tygia' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, { error: 'Không kết nối được máy chủ, kiểm tra mạng rồi thử lại' }); }
  let data: unknown = null;
  try { data = await r.json(); } catch { data = null; }
  if (r.status === 401 && path !== 'auth/login' && onAuthLost) onAuthLost();
  if (!r.ok) throw new ApiError(r.status, data as ApiErrorBody | null);
  return data as T;
}
export const get = <T = any>(p: string) => api<T>(p);
export const post = <T = any>(p: string, body?: unknown) => api<T>(p, { method: 'POST', body: body ?? {} });
export const put = <T = any>(p: string, body?: unknown) => api<T>(p, { method: 'PUT', body });
export const del = <T = any>(p: string) => api<T>(p, { method: 'DELETE' });
