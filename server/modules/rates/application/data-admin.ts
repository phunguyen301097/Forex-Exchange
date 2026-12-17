// Quản lý dữ liệu tỷ giá (Quản trị › Dữ liệu tỷ giá, quyền manageData: chỉ Quản trị).
// Xem, sửa, thêm, xoá mềm vào thùng rác, khôi phục, sửa hàng loạt, xem và hoàn tác lần nạp.
// Mỗi thao tác ghi: một giao dịch gồm sửa số, vết rate_change, rồi phát sự kiện (nhật ký, nến trong ngày, cảnh báo nghe cùng giao dịch).
import type { Database } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { dmyOf, localDate } from '../../../kernel/time.js';
import { KIND_LABEL, type Market } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { DeleteRatesInput, Input, RateFilterInput, RestoreTrashInput, SaveRateInput, ScaleRatesInput } from '../../../../shared/contracts/inputs.js';
import { deviation, MANUAL_CONFIRM_RATIO, type Quote, type RateKey } from '../domain/rate.js';
import type { RateEvent } from '../domain/events.js';
import type { RateRepository } from '../infrastructure/rate.repository.js';
import type { DataAdminRepository, RateFilter } from '../infrastructure/data-admin.repository.js';

/** Xuất Excel theo bộ lọc: tối đa từng này dòng một lần. */
export const EXPORT_MAX = 100_000;
const num = (v: unknown) => (v == null ? null : Number(v));
const quoteOf = (r: { buy: unknown; sell: unknown; mid: unknown }) => ({ buy: num(r.buy), sell: num(r.sell), mid: num(r.mid) });

export class DataAdmin {
  constructor(
    private readonly repo: DataAdminRepository,
    private readonly rates: RateRepository,
    private readonly events: EventPublisher<RateEvent>,
    private readonly db: Database,
    private readonly deps: { markets(): Promise<Market[]>; settings(): Promise<Settings> },
  ) {}

  private async market(id: string) {
    const m = (await this.deps.markets()).find(x => x.id === id);
    if (!m) throw bad('Không có thị trường này');
    return m;
  }
  private label = (m: Market, kind: RateKey['kind']) => `${KIND_LABEL[kind]} ${m.name}`;

  /** Danh sách dòng số theo bộ lọc, kèm tổng số dòng và cờ đáng ngờ (ngưỡng nhảy = thr.day %). */
  async browse(f: Input<typeof RateFilterInput>) {
    const { thr } = await this.deps.settings();
    const rows = await this.repo.browse(toFilter(f), thr.day, f.size, f.page);
    return { rows: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0, page: f.page, size: f.size, jumpPct: thr.day };
  }

  /** Mọi dòng theo bộ lọc để xuất Excel (tối đa EXPORT_MAX). */
  async exportRows(f: Input<typeof RateFilterInput>) {
    const { thr } = await this.deps.settings();
    const rows = await this.repo.browse(toFilter(f), thr.day, EXPORT_MAX, 1);
    return { rows: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0, capped: (rows[0]?.total ?? 0) > EXPORT_MAX };
  }

  /** Lịch sử một dòng: số đang có và mọi thay đổi (quản lý dữ liệu, nhập tay). */
  async rowHistory(k: { market: string; kind: RateKey['kind']; d: string }) {
    const key: RateKey = { market_id: k.market, kind: k.kind, d: k.d };
    const [row, changes] = await Promise.all([this.repo.row(key), this.repo.history(key)]);
    return { row, changes };
  }

  /** Sửa hoặc thêm một dòng. Số ghi thành số nhập tay (bot không thay trừ khi nguồn ra số mới, như nhập tay thường).
   *  Lệch hơn MANUAL_CONFIRM_RATIO so với ngày có số liền trước thì hỏi lại (409 confirm). */
  async save(user: CurrentUser, input: Input<typeof SaveRateInput>, ip: string | null) {
    const m = await this.market(input.market);
    if (input.kind === 'free' && !m.has_free) throw bad(`${m.name} không theo dõi giá tự do`);
    if (input.d > localDate(m.tz)) throw bad('Không nhập số cho ngày trong tương lai');
    const key: RateKey = { market_id: m.id, kind: input.kind, d: input.d };
    const quote: Quote = { buy: input.buy, sell: input.sell, mid: (input.buy + input.sell) / 2 };
    if (!input.confirm) {
      const prev = await this.rates.previous(key);
      if (prev && Number(prev.mid) > 0 && deviation(quote.mid, Number(prev.mid)) > MANUAL_CONFIRM_RATIO)
        throw new HttpError(409, `Số trung bình lệch ${(deviation(quote.mid, Number(prev.mid)) * 100).toFixed(1)}% so với ngày ${dmyOf(prev.d)}. Vẫn lưu?`, { confirm: true });
    }
    return this.db.tx(async t => {
      const cur = await this.rates.current(key, t);
      const old = cur ? { ...quoteOf(cur), flag: cur.flag } : null;
      await this.rates.upsertManual(t, key, quote, user.id);
      const action = old ? 'edit' : 'add';
      await this.repo.insertChange({ userId: user.id, userName: user.name, action, key, old, new: quote, reason: input.reason }, t);
      await this.events.publish({ type: 'RateManuallyEdited', key, quote, old: old && { buy: old.buy ?? old.mid!, sell: old.sell ?? old.mid!, mid: old.mid! }, userId: user.id,
        audit: { actor: user, type: 'Dữ liệu', action: `${old ? 'Sửa' : 'Thêm'} số ${this.label(m, key.kind)} ngày ${dmyOf(key.d)} (quản lý dữ liệu)`, detail: { old, new: quote, reason: input.reason }, ip } }, t);
      return { ok: true, action };
    });
  }

  /** Xoá mềm: chuyển vào thùng rác (giữ params.trashDays ngày), xoá nến trong ngày của các ngày đó. */
  async remove(user: CurrentUser, input: Input<typeof DeleteRatesInput>, ip: string | null) {
    const keys = input.keys?.map(k => ({ market_id: k.market, kind: k.kind, d: k.d }));
    const range = keys?.length ? undefined : input.range;
    return this.db.tx(async t => {
      const moved = await this.repo.trash(t, keys?.length ? { keys } : { range }, user, input.reason);
      if (!moved.length) return { deleted: 0 };
      const ds = moved.map(r => r.d).sort();
      const scope = range ? { market: range.market, kind: range.kind, from: range.from, to: range.to } : undefined;
      // Xoá theo khoảng: một vết cho cả khoảng; xoá theo danh sách: một vết cho từng dòng, để xem lịch sử dòng nào cũng thấy
      if (range) await this.repo.insertChange({ userId: user.id, userName: user.name, action: 'delete', range, count: moved.length, reason: input.reason }, t);
      else await this.repo.insertChanges(t, user, 'delete', moved, input.reason);
      await this.events.publish({ type: 'RatesBulkChanged', action: 'delete', count: moved.length,
        audit: { actor: user, type: 'Dữ liệu', action: `Xoá ${moved.length} dòng số vào thùng rác (${ds[0] === ds.at(-1) ? dmyOf(ds[0]) : `${dmyOf(ds[0])} – ${dmyOf(ds.at(-1)!)}`})`,
          detail: { scope: scope ?? null, reason: input.reason, sample: moved.slice(0, 20) }, ip } }, t);
      return { deleted: moved.length };
    });
  }

  async trashList(page: number, size: number) {
    const { params } = await this.deps.settings();
    const rows = await this.repo.trashList(size, page, params.trashDays);
    return { rows: rows.map(({ total, ...r }) => r), total: rows[0]?.total ?? 0, page, size, trashDays: params.trashDays };
  }

  /** Khôi phục từ thùng rác: chỉ ngày đang trống; ngày đã có số mới thì để lại và báo. */
  async restore(user: CurrentUser, input: Input<typeof RestoreTrashInput>, ip: string | null) {
    return this.db.tx(async t => {
      const back = await this.repo.restore(t, input.ids);
      await this.repo.insertChanges(t, user, 'restore', back, 'Khôi phục từ thùng rác');
      if (back.length) await this.events.publish({ type: 'RatesBulkChanged', action: 'restore', count: back.length,
        audit: { actor: user, type: 'Dữ liệu', action: `Khôi phục ${back.length} dòng số từ thùng rác`, detail: { sample: back.slice(0, 20) }, ip } }, t);
      return { restored: back.length, skipped: input.ids.length - back.length };
    });
  }

  /** Sửa hàng loạt: nhân số trong một khoảng với hệ số (vd nạp nhầm đơn vị). */
  async scale(user: CurrentUser, input: Input<typeof ScaleRatesInput>, ip: string | null) {
    const m = await this.market(input.market);
    const range = { market: m.id, kind: input.kind, from: input.from, to: input.to };
    return this.db.tx(async t => {
      const n = await this.repo.scale(t, range, input.factor, user.id);
      if (!n) return { updated: 0 };
      await this.repo.insertChange({ userId: user.id, userName: user.name, action: 'scale', range, new: { factor: input.factor }, count: n, reason: input.reason }, t);
      await this.events.publish({ type: 'RatesBulkChanged', action: 'scale', count: n,
        audit: { actor: user, type: 'Dữ liệu', action: `Nhân ${n} dòng số ${this.label(m, input.kind)} từ ${dmyOf(input.from)} đến ${dmyOf(input.to)} với hệ số ${input.factor}`, detail: { ...range, factor: input.factor, reason: input.reason }, ip } }, t);
      return { updated: n };
    });
  }

  async batch(id: number) {
    const b = await this.repo.batch(id);
    if (!b) throw new HttpError(404, 'Không có lần nạp này');
    return b;
  }

  /** Hoàn tác một lần nạp: số lịch sử cũ bị ghi đè được trả lại; dòng lần nạp thêm mới vào thùng rác;
   *  dòng đã được sửa sau đó (bot, nhập tay, quản lý dữ liệu) giữ nguyên và báo lại. Hoàn tác một lần. */
  async undoBatch(user: CurrentUser, id: number, reason: string, ip: string | null) {
    const b = await this.repo.batch(id);
    if (!b) throw new HttpError(404, 'Không có lần nạp này');
    if (b.undone_at) throw new HttpError(409, `Lần nạp #${id} đã hoàn tác lúc trước`);
    // Lần nạp trước khi có mã lần nạp trên từng dòng (trước migration 008), hoặc mọi dòng đã bị xoá: không còn gì để hoàn tác
    if (!b.live) throw new HttpError(409, `Lần nạp #${id} không còn dòng nào mang mã lần nạp (lần nạp trước khi có tính năng hoàn tác, hoặc các dòng đã bị xoá). Muốn gỡ số của lần này, dùng Xoá theo khoảng ở tab Dữ liệu.`);
    return this.db.tx(async t => {
      const kept = await this.repo.keptAfterEdit(t, id);
      const restored = await this.repo.restoreOverwritten(t, id);
      const moved = await this.repo.trash(t, { batch: id, onlyHistory: true }, user, `Hoàn tác lần nạp #${id}: ${reason}`);
      const note = `Trả lại ${restored} số cũ, chuyển ${moved.length} dòng vào thùng rác${kept.length ? `, giữ ${b.edited} dòng đã sửa sau khi nạp` : ''}`;
      await this.repo.markUndone(t, id, user.name, `${note}. Lý do: ${reason}`);
      await this.repo.insertChange({ userId: user.id, userName: user.name, action: 'undo', batchId: id, count: restored + moved.length, reason, new: { restored, trashed: moved.length, kept: b.edited } }, t);
      await this.events.publish({ type: 'RatesBulkChanged', action: 'undo', count: restored + moved.length,
        audit: { actor: user, type: 'Dữ liệu', action: `Hoàn tác lần nạp #${id} (${b.file || 'không tên'}): ${note}`, detail: { batchId: id, reason }, ip } }, t);
      return { restored, trashed: moved.length, kept };
    });
  }
}

const toFilter = (f: Input<typeof RateFilterInput>): RateFilter =>
  ({ market: f.market || undefined, kind: f.kind, from: f.from, to: f.to, origin: f.origin, batch: f.batch ?? undefined, flagged: f.flagged });
