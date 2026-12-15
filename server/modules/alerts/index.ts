// Module Cảnh báo (TN09): thiếu số, biến động lớn. Mỗi thị trường, loại, ngày chỉ một cảnh báo.
// Nghe sự kiện của module tỷ giá để tự đóng hoặc mở cảnh báo; chuyên viên đóng tay qua API.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import type { EventBus } from '../../kernel/events/event-bus.js';
import { HttpError } from '../../kernel/http/errors.js';
import { route } from '../../kernel/http/router.js';
import { KIND_LABEL } from '../../../shared/contracts/catalog.js';
import type { Thresholds } from '../../../shared/contracts/settings.js';
import type { RateEvent } from '../rates/index.js';

export type AlertKind = 'missing' | 'free_missing' | 'jump' | 'free_jump';
export interface NewAlert { market_id: string; kind: AlertKind; d: string; level: 'warning' | 'error'; title: string; detail?: string | null; action?: string | null }

class AlertRepository {
  constructor(private readonly db: Executor) {}
  async open(a: NewAlert, ex: Executor = this.db) {
    await ex.query(`insert into alert(market_id, kind, d, level, title, detail, action) values ($1,$2,$3,$4,$5,$6,$7) on conflict (market_id, kind, d) do nothing`,
      [a.market_id, a.kind, a.d, a.level, a.title, a.detail || null, a.action || null]);
  }
  async closeFor(marketId: string, kinds: AlertKind[], d: string, note: string, by: number | null, ex: Executor = this.db) {
    if (by == null) await ex.query(`update alert set open = false, closed_at = now(), closed_note = $4 where market_id = $1 and kind = any($2) and d = $3 and open`, [marketId, kinds, d, note]);
    else await ex.query(`update alert set open = false, closed_at = now(), closed_by = $4, closed_note = 'Đã nhập tay' where market_id = $1 and d = $2 and kind = any($3) and open`, [marketId, d, kinds, by]);
  }
  closeById(id: number, by: number, note: string) {
    return one<{ market_id: string; title: string }>(this.db, `update alert set open = false, closed_at = now(), closed_by = $2, closed_note = $3 where id = $1 and open returning market_id, title`, [id, by, note]);
  }
}

export function createAlertsModule(deps: { db: Executor; audit: AuditTrail; events: EventBus<RateEvent>; thresholds(): Promise<Thresholds> }) {
  const repo = new AlertRepository(deps.db);

  // Bot đã lấy được số: đóng cảnh báo thiếu số; biến động lớn so với ngày có số liền trước thì mở cảnh báo.
  deps.events.on('RateRecorded', async (e, ex) => {
    const { key, quote, prev } = e;
    await repo.closeFor(key.market_id, ['missing', 'free_missing'], key.d, 'Bot đã lấy được số', null, ex);
    if (!prev || !(prev.mid > 0)) return;
    const thr = await deps.thresholds();
    const ch = (quote.mid / prev.mid - 1) * 100;
    if (Math.abs(ch) < thr.day) return;
    const p = Math.abs(ch).toFixed(2).replace('.', ',');
    await repo.open({ market_id: key.market_id, kind: key.kind === 'free' ? 'free_jump' : 'jump', d: key.d, level: 'warning',
      title: `${e.marketName} ${ch > 0 ? 'tăng' : 'giảm'} ${p}% so với ngày trước (${KIND_LABEL[key.kind]})`,
      detail: `Vượt ngưỡng biến động ${thr.day}% một ngày. Kiểm tra lại trên trang ${e.sourceName}.`, action: 'Xem biểu đồ' }, ex);
  });
  // Chuyên viên nhập tay: đóng cảnh báo thiếu số cùng giao dịch.
  deps.events.on('RateManuallyEdited', async (e, ex) => {
    await repo.closeFor(e.key.market_id, [e.key.kind === 'free' ? 'free_missing' : 'missing'], e.key.d, 'Đã nhập tay', e.userId, ex);
  });

  return {
    open: (a: NewAlert) => repo.open(a),
    routes: [
      route('POST', 'alerts/:id/close', 'editRates', async ({ user, params, body, ip }) => {
        const a = await repo.closeById(Number(params.id), user.id, String(body.note || 'Đóng tay').slice(0, 300));
        if (!a) throw new HttpError(404, 'Cảnh báo không còn mở');
        await deps.audit.record({ actor: user, type: 'Cảnh báo', action: `Đóng cảnh báo: ${a.title}`, ip });
        return { ok: true };
      }),
    ],
  };
}
