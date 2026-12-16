import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { AuditFilterInput, AuditQuery, ExportLogInput } from '../../../../shared/contracts/inputs.js';
import type { AuditQueries } from '../application/queries.js';
import type { AuditCommands } from '../application/commands.js';

export const auditRoutes = (q: AuditQueries, c: AuditCommands) => [
  route('GET', 'admin/audit', 'audit', async ({ query }) => {
    const { size, page, ...f } = parse(AuditQuery, query);
    return q.list(f, size, page);
  }),
  route('GET', 'admin/audit/export', 'audit', ({ query, user, ip }) => c.export(parse(AuditFilterInput, query), query, user, ip)),
  // Giao diện báo đã xuất file (Excel, ảnh biểu đồ…): chỉ ghi nhật ký
  route('POST', 'log/export', 'export', async ({ user, body, ip }) => {
    await c.logExport(user, parse(ExportLogInput, body).what, ip);
    return { ok: true };
  }),
];
