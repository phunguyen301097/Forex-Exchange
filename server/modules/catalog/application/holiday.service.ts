// Use case lịch nghỉ (QT02): thêm, xoá ngày nghỉ theo thị trường.
import type { AuditTrail } from '../../../kernel/audit.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { YMD, dmyOf } from '../../../kernel/time.js';
import type { CatalogRepository } from '../infrastructure/catalog.repository.js';

const label = (md: string | null, d: string | null) => (md ? dmyOf(md) + ' hằng năm' : dmyOf(d!));

export class HolidayService {
  constructor(private readonly repo: CatalogRepository, private readonly audit: AuditTrail) {}

  async add(user: CurrentUser, body: any, ip: string | null) {
    const ids = await this.repo.marketIds();
    const markets = (Array.isArray(body?.markets) ? body.markets : []).filter((x: unknown) => ids.includes(x as string));
    if (!markets.length) throw bad('Chọn ít nhất một thị trường');
    const note = String(body.note || '').trim();
    if (!note) throw bad('Cần ghi chú ngày nghỉ');
    let md: string | null = null, d: string | null = null;
    if (body.repeat) { if (!/^\d{2}-\d{2}$/.test(body.md || '')) throw bad('Ngày lặp lại dạng MM-DD'); md = body.md; }
    else { if (!YMD.test(body.d || '')) throw bad('Ngày dạng YYYY-MM-DD'); d = body.d; }
    const r = await this.repo.addHoliday(md, d, markets, note);
    await this.audit.record({ actor: user, type: 'Cấu hình', action: `Thêm ngày nghỉ ${label(md, d)}: ${note}`, detail: { markets }, ip });
    return r;
  }

  async remove(user: CurrentUser, id: number, ip: string | null) {
    const h = await this.repo.deleteHoliday(id);
    if (!h) throw new HttpError(404, 'Không có ngày nghỉ này');
    await this.audit.record({ actor: user, type: 'Cấu hình', action: `Xoá ngày nghỉ ${label(h.md, h.d)}: ${h.note}`, ip });
    return { ok: true };
  }
}
