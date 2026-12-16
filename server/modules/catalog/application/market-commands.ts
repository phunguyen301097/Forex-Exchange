// Command danh mục thị trường (bảng master dùng chung): thêm, sửa, xoá, khôi phục.
// Thêm thị trường thì tạo sẵn nguồn nhập tay; chọn bộ đọc (bot) ở Quản trị › Nguồn.
// Xoá là ẩn khỏi danh mục, giữ dữ liệu tỷ giá để khôi phục được (không xoá số liệu nghiệp vụ).
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import type { Input, CreateMarketInput, UpdateMarketInput } from '../../../../shared/contracts/inputs.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { CatalogRepository } from '../infrastructure/catalog.repository.js';
import type { CatalogEvent } from '../domain/events.js';

const freeSourceId = (id: string) => id + '-f';
/** Tên khác: bỏ khoảng trắng thừa, bỏ trùng, cách nhau bằng dấu phẩy. */
export const cleanAliases = (s: string | undefined) =>
  [...new Set(String(s || '').split(',').map(x => x.trim()).filter(Boolean))].join(', ');

export class MarketCommands {
  constructor(private readonly repo: CatalogRepository, private readonly events: EventPublisher<CatalogEvent>, private readonly db: Executor) {}

  list() { return this.repo.allMarkets(); }

  async create(user: CurrentUser, v: Input<typeof CreateMarketInput>, ip: string | null) {
    if (await this.repo.market(v.id)) throw bad('Mã thị trường đã có (kể cả thị trường đã xoá); chọn mã khác hoặc khôi phục thị trường cũ');
    const m: Market = {
      id: v.id, ord: v.ord ?? await this.repo.nextOrd(), name: v.name, cur: v.cur, dec: v.dec ?? 2, tz: v.tz,
      i: v.i ?? 0.05, pi: v.pi ?? 0.05, intra: !!v.intra, intra_note: v.intra_note || null, has_free: !!v.has_free,
      rule: v.rule || null, aliases: cleanAliases(v.aliases),
    };
    await this.repo.insertMarket(m);
    await this.repo.ensureSource(m.id, m.id, 'listed');
    if (m.has_free) await this.repo.ensureSource(freeSourceId(m.id), m.id, 'free');
    await this.events.publish({ type: 'MarketCreated', id: m.id, audit: { actor: user, type: 'Cấu hình',
      action: `Thêm thị trường ${m.name} (${m.id}, ${m.cur})`, detail: m, ip } }, this.db);
    return { ok: true, id: m.id };
  }

  async update(user: CurrentUser, id: string, p: Input<typeof UpdateMarketInput>, ip: string | null) {
    const s = await this.repo.market(id);
    if (!s) throw new HttpError(404, 'Không có thị trường này');
    const v = {
      ...s, ord: p.ord ?? s.ord, name: p.name || s.name, cur: p.cur ?? s.cur, dec: p.dec ?? s.dec, tz: p.tz ?? s.tz,
      i: p.i ?? Number(s.i), pi: p.pi ?? Number(s.pi), intra: p.intra ?? s.intra,
      intra_note: p.intra_note === undefined ? s.intra_note : p.intra_note || null,
      has_free: p.has_free ?? s.has_free, rule: p.rule === undefined ? s.rule : p.rule || null,
      aliases: p.aliases === undefined ? s.aliases || '' : cleanAliases(p.aliases), active: p.active ?? s.active ?? true,
    };
    await this.repo.updateMarket(v);
    if (v.has_free && !(await this.repo.hasSource(id, 'free'))) await this.repo.ensureSource(freeSourceId(id), id, 'free');
    const changed = (Object.keys(v) as (keyof typeof v)[]).filter(k => String(v[k] ?? '') !== String((s as any)[k] ?? ''));
    const restored = changed.includes('active') && v.active;
    await this.events.publish({ type: 'MarketUpdated', id, changed, audit: { actor: user, type: 'Cấu hình',
      action: restored ? `Khôi phục thị trường ${v.name} (${id})` : `Sửa thị trường ${v.name} (${id}): ${changed.join(', ') || 'không đổi'}`,
      detail: Object.fromEntries(changed.map(k => [k, { old: (s as any)[k], new: v[k] }])), ip } }, this.db);
    return { ok: true };
  }

  async remove(user: CurrentUser, id: string, ip: string | null) {
    const s = await this.repo.market(id);
    if (!s || s.active === false) throw new HttpError(404, 'Không có thị trường này');
    if ((await this.repo.marketIds()).length <= 1) throw bad('Cần giữ ít nhất một thị trường');
    await this.repo.updateMarket({ ...s, i: Number(s.i), pi: Number(s.pi), active: false });
    await this.events.publish({ type: 'MarketRemoved', id, audit: { actor: user, type: 'Cấu hình',
      action: `Xoá thị trường ${s.name} (${id}) khỏi danh mục; dữ liệu tỷ giá cũ được giữ để khôi phục`, ip } }, this.db);
    return { ok: true };
  }
}
