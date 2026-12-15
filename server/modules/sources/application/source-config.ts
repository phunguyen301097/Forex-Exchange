// Use case cấu hình nguồn (QT01): tên, mức tự động, quy tắc, giờ chạy, thử lại, bật/tắt.
import type { AuditTrail } from '../../../kernel/audit.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { HM } from '../../../kernel/time.js';
import type { SourceRepository } from '../infrastructure/source.repository.js';

const intIn = (v: unknown, a: number, b: number, name: string) => { const n = Number(v); if (!Number.isInteger(n) || n < a || n > b) throw bad(`${name} phải là số nguyên từ ${a} đến ${b}`); return n; };

export class SourceConfig {
  constructor(private readonly repo: SourceRepository, private readonly audit: AuditTrail) {}

  list() { return this.repo.listForAdmin(); }

  async update(user: CurrentUser, id: string, body: any, ip: string | null) {
    const s = await this.repo.byId(id);
    if (!s) throw new HttpError(404, 'Không có nguồn này');
    const v = {
      name: String(body.name ?? s.name).trim().slice(0, 100) || s.name,
      lvl: ['API', 'Đọc trang web', 'Nhập tay'].includes(body.lvl) ? body.lvl : s.lvl,
      rule: body.rule == null ? s.rule : String(body.rule).slice(0, 500),
      run_at: body.run_at == null ? s.run_at : (HM.test(body.run_at) ? body.run_at : (() => { throw bad('Giờ chạy dạng HH:MM'); })()),
      run_at2: body.run_at2 === undefined ? (s.run_at2 ?? null) : body.run_at2 === null || body.run_at2 === '' ? null : (HM.test(body.run_at2) ? body.run_at2 : (() => { throw bad('Giờ chạy lần 2 dạng HH:MM'); })()),
      lag: body.lag == null ? s.lag : intIn(body.lag, 0, 3, 'Lệch ngày'),
      retry: body.retry == null ? s.retry : intIn(body.retry, 0, 10, 'Số lần thử lại'),
      gap: body.gap == null ? s.gap : intIn(body.gap, 1, 120, 'Khoảng cách thử lại'),
      fallback: body.fallback == null ? s.fallback : String(body.fallback).slice(0, 100),
      enabled: body.enabled == null ? s.enabled : !!body.enabled,
    };
    await this.repo.update(s.id, v);
    const changed = (Object.keys(v) as (keyof typeof v)[]).filter(k => String(v[k]) !== String(s[k]));
    await this.audit.record({ actor: user, type: 'Cấu hình',
      action: changed.length === 1 && changed[0] === 'enabled' ? `${v.enabled ? 'Bật' : 'Tắt'} nguồn ${s.name} (${s.market_id})` : `Sửa cấu hình nguồn ${s.name} (${s.market_id}): ${changed.join(', ') || 'không đổi'}`,
      detail: Object.fromEntries(changed.map(k => [k, { old: s[k], new: v[k] }])), ip });
    return { ok: true };
  }
}
