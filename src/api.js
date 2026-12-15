// Gọi API máy chủ. Mọi yêu cầu kèm cookie phiên; yêu cầu ghi kèm tiêu đề riêng để máy chủ chống giả mạo.
export class ApiError extends Error { constructor(status, body) { super(body?.error || 'Lỗi ' + status); this.status = status; this.body = body || {}; } }

let onAuthLost = null;
export const setAuthLost = f => { onAuthLost = f; };

export async function api(path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch('/api/' + path, {
      method, credentials: 'same-origin',
      headers: { accept: 'application/json', ...(method !== 'GET' ? { 'content-type': 'application/json', 'x-requested-with': 'tygia' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, { error: 'Không kết nối được máy chủ, kiểm tra mạng rồi thử lại' }); }
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  if (r.status === 401 && path !== 'auth/login' && onAuthLost) onAuthLost();
  if (!r.ok) throw new ApiError(r.status, data);
  return data;
}
export const get = p => api(p);
export const post = (p, body) => api(p, { method: 'POST', body: body ?? {} });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const del = p => api(p, { method: 'DELETE' });
