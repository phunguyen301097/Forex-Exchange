// Command nhập tay (TN13, ĐX1) và nhập số đối chiếu chạy song song (ĐX2).
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { dmyOf, localDate } from '../../../kernel/time.js';
import { KIND_LABEL } from '../../../../shared/contracts/catalog.js';
import type { Input, ManualEntryInput, ParallelEntryInput } from '../../../../shared/contracts/inputs.js';
import { confirmQuestion } from '../domain/rules.js';
import type { EditRepository } from '../infrastructure/edit.repository.js';
import type { ManualEntryDeps } from './ports.js';

export class ManualEntryCommands {
  constructor(private readonly repo: EditRepository, private readonly deps: ManualEntryDeps) {}

  /** Nhập tay hoặc sửa số. Chỉ Chuyên viên P.ĐTTC. Một giao dịch: ghi số, vết sửa, rồi phát RateManuallyEdited
   *  (bên nghe ghi nến trong ngày, đóng cảnh báo thiếu số, ghi nhật ký cùng giao dịch). */
  async manual(user: CurrentUser, input: Input<typeof ManualEntryInput>, ip: string | null) {
    const m = await this.deps.market(input.market);
    if (!m) throw bad('Không có thị trường này');
    const { kind, reason, buy, sell } = input;
    if (kind === 'free' && !m.has_free) throw bad(`${m.name} không theo dõi giá tự do`);
    const d = input.d || localDate(m.tz);
    if (d > localDate(m.tz)) throw bad('Không nhập số cho ngày trong tương lai');
    const mid = (buy + sell) / 2;
    const ask = input.confirm ? null : confirmQuestion(mid, (await this.deps.rates.previous(m.id, kind, d))?.mid);
    if (ask) throw new HttpError(409, ask, { confirm: true });
    const key = { market_id: m.id, kind, d } as const, quote = { buy, sell, mid };
    await this.deps.db.tx(async t => {
      const old = await this.deps.rates.writeManual(t, key, quote, user.id);
      await this.repo.insert(t, { userId: user.id, userName: user.name, ...key, old, ...quote, reason });
      await this.deps.events.publish({ type: 'RateManuallyEdited', key, quote, old, userId: user.id,
        audit: { actor: user, type: 'Sửa số liệu', action: `Nhập tay ${KIND_LABEL[kind]} ${m.name} ngày ${dmyOf(d)}`, detail: { old: old || null, new: quote, reason }, ip } }, t);
    });
    return { ok: true, d };
  }

  /** Nhập số đối chiếu chạy song song. */
  async parallelEntry(user: CurrentUser, input: Input<typeof ParallelEntryInput>, ip: string | null) {
    const m = await this.deps.market(input.market);
    if (!m) throw bad('Không có thị trường này');
    const { d, buy, sell } = input;
    if (d > localDate(m.tz)) throw bad('Ngày không hợp lệ');
    await this.repo.upsertParallel(m.id, d, buy, sell, user.id);
    await this.deps.events.publish({ type: 'ParallelEntryRecorded', marketId: m.id, d,
      audit: { actor: user, type: 'Sửa số liệu', action: `Nhập số đối chiếu chạy song song ${m.name} ngày ${dmyOf(d)}`, detail: { buy, sell }, ip } }, this.deps.db);
    return { ok: true };
  }
}
