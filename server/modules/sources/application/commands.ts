// Command cấu hình nguồn (QT01): tên, mức tự động, quy tắc, giờ chạy, thử lại, bật/tắt.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError } from '../../../kernel/http/errors.js';
import type { Input, UpdateSourceInput } from '../../../../shared/contracts/inputs.js';
import { mergeSourcePatch } from '../domain/schedule.js';
import { readerList } from '../infrastructure/rate-readers.js';
import type { SourceEvent } from '../domain/events.js';
import type { SourceRepository } from '../infrastructure/source.repository.js';

export class SourceCommands {
  constructor(private readonly repo: SourceRepository, private readonly events: EventPublisher<SourceEvent>, private readonly db: Executor) {}

  async update(user: CurrentUser, id: string, patch: Input<typeof UpdateSourceInput>, ip: string | null) {
    const s = await this.repo.byId(id);
    if (!s) throw new HttpError(404, 'Không có nguồn này');
    // Đổi bộ đọc: chỉ nhận bộ đọc có trong mã nguồn; địa chỉ và mức tự động theo bộ đọc mới, tham số bộ đọc về mặc định
    let base = s as any;
    if (patch.reader && patch.reader !== s.reader) {
      const r = readerList().find(x => x.id === patch.reader);
      if (!r) throw new HttpError(400, 'Không có bộ đọc này');
      if (s.kind === 'free' && r.id !== 'manual' && !r.anyCurrency) throw new HttpError(400, 'Giá tự do chỉ dùng bộ đọc Binance P2P hoặc nhập tay');
      base = { ...s, reader: r.id, url: r.host, opts: {}, lvl: r.id === 'manual' ? 'Nhập tay' : /API|JSON/.test(r.method) ? 'API' : 'Đọc trang web',
        name: patch.name || (s.reader === 'manual' || s.name === readerList().find(x => x.id === s.reader)?.name ? r.name : s.name) };
    }
    const v = { ...mergeSourcePatch(base, { ...patch, lvl: patch.reader && patch.reader !== s.reader ? undefined : patch.lvl }), reader: base.reader as string, url: base.url as string };
    await this.repo.update(s.id, v);
    const changed = (Object.keys(v) as (keyof typeof v)[]).filter(k => JSON.stringify(v[k] ?? null) !== JSON.stringify((s as any)[k] ?? null));
    await this.events.publish({ type: 'SourceUpdated', id: s.id, changed, audit: { actor: user, type: 'Cấu hình',
      action: changed.length === 1 && changed[0] === 'enabled' ? `${v.enabled ? 'Bật' : 'Tắt'} nguồn ${s.name} (${s.market_id})` : `Sửa cấu hình nguồn ${s.name} (${s.market_id}): ${changed.join(', ') || 'không đổi'}`,
      detail: Object.fromEntries(changed.map(k => [k, { old: s[k], new: v[k] }])), ip } }, this.db);
    return { ok: true };
  }
}
