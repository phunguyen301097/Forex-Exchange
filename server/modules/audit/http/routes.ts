import { route } from '../../../kernel/http/router.js';
import type { AuditQueries } from '../application/queries.js';

export const auditRoutes = (q: AuditQueries) => [
  route('GET', 'admin/audit', 'audit', ({ query }) => q.list(query)),
  route('GET', 'admin/audit/export', 'audit', ({ query, user, ip }) => q.export(query, user, ip)),
  // Giao diện báo đã xuất file (Excel, ảnh biểu đồ…): chỉ ghi nhật ký
  route('POST', 'log/export', 'export', async ({ user, body, ip }) => {
    await q.logExport(user, String(body.what || 'Xuất file').slice(0, 300), ip);
    return { ok: true };
  }),
];
