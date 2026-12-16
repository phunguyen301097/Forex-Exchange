// Command của module tỷ giá: ghi số bot đọc được, ghi số nhập tay (gọi từ module nhập tay), nạp hàng loạt.
import type { Database, Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import { addDaysYmd, dmyOf, localDate, localHM } from '../../../kernel/time.js';
import type { Actor } from '../../../kernel/audit.js';
import { KIND_LABEL } from '../../../../shared/contracts/catalog.js';
import type { RateKind } from '../../../../shared/contracts/catalog.js';
import { botDecision, type Quote, type RateKey } from '../domain/rate.js';
import type { RateEvent } from '../domain/events.js';
import type { BulkRow, RateRepository } from '../infrastructure/rate.repository.js';

export interface BotReading { buy: number; sell: number; srcDate?: string | null; srcTime?: string | null }
/** lag: số ngày lệch (số nguồn công bố ngày n + lag dùng cho ngày n), cấu hình ở Quản trị › Nguồn. */
export interface ReadingSource { market_id: string; kind: RateKind; tz: string; name: string; market_name: string; lag?: number }

export class RateCommands {
  constructor(private readonly repo: RateRepository, private readonly events: EventPublisher<RateEvent>, private readonly db: Database) {}

  /** Lưu số bot đọc được theo luật "số mới nhất thắng" (domain/rate.ts botDecision): số lịch sử giữ nguyên;
   *  số nhập tay chỉ bị thay khi nguồn đã ra số mới sau lúc nhập. Số không lên bảng điện vẫn được nhớ để lần sau so.
   *  Một giao dịch: ghi số, rồi phát RateRecorded để bên nghe (nến trong ngày, cảnh báo, nhật ký) chạy cùng giao dịch,
   *  nên lỗi giữa chừng thì huỷ cả. */
  recordBotReading(src: ReadingSource, r: BotReading): Promise<string> {
    // Lệch ngày (vd Peru: số SUNAT công bố ngày n+1 là tỷ giá của ngày n): lùi ngày công bố đi lag ngày lịch
    const key: RateKey = { market_id: src.market_id, kind: src.kind, d: addDaysYmd(r.srcDate || localDate(src.tz), -(src.lag || 0)) };
    const quote: Quote = { buy: r.buy, sell: r.sell, mid: (r.buy + r.sell) / 2 };
    const srcTime = r.srcTime || null;
    return this.db.tx(async t => {
      const cur = await this.repo.current(key, t);
      const manualAt = cur?.flag === 'manual' ? { d: localDate(src.tz, new Date(cur.at_ms)), hm: localHM(src.tz, new Date(cur.at_ms)) } : null;
      const decision = botDecision(cur && { ...cur, bot_mid: cur.bot_mid == null ? null : Number(cur.bot_mid), manualAt }, { d: key.d, mid: quote.mid, srcTime });
      let shown = false;
      if (decision === 'keep') await this.repo.noteBotReading(key, quote, srcTime, t);
      else shown = await this.repo.upsertAuto(key, quote, src.name, srcTime, t, decision === 'replaceManual' ? cur!.stamp : null);
      const replaced = shown && decision === 'replaceManual' ? { buy: Number(cur!.buy), sell: Number(cur!.sell), mid: Number(cur!.mid) } : null;
      const prev = await this.repo.previous(key, t);
      await this.events.publish({
        type: 'RateRecorded', key, quote, marketName: src.market_name, sourceName: src.name, prev, shown,
        ...(replaced ? { audit: { actor: null, type: 'Sửa số liệu' as const, action: `Bot thay số nhập tay ${KIND_LABEL[key.kind]} ${src.market_name} ngày ${dmyOf(key.d)} bằng số mới của nguồn`,
          detail: { old: replaced, new: quote, source: src.name, srcTime } } } : {}),
      }, t);
      return key.d;
    });
  }

  /** Ghi số nhập tay trong giao dịch của bên gọi: số nhập tay luôn thắng số bot. Trả về số cũ để lưu vết.
   *  Bên gọi phát RateManuallyEdited trong cùng giao dịch (nến trong ngày, đóng cảnh báo, nhật ký nghe sự kiện này). */
  async writeManual(t: Executor, key: RateKey, quote: Quote, userId: number) {
    const old = await this.repo.current(key, t);
    await this.repo.upsertManual(t, key, quote, userId);
    return old ? { buy: old.buy, sell: old.sell, mid: old.mid } : null;
  }

  /** Giữ số ngày gần nhất cho một ngày còn trống (QT06): khi chuyên viên đóng cảnh báo thiếu số, hoặc quá hạn nhập bù.
   *  Số giữ là số tạm: bot đọc được hoặc chuyên viên nhập thì thay. Không có số trước thì không ghi. */
  async holdPrevious(key: RateKey, marketName: string, reason: string, actor: Actor | null, ex?: Executor): Promise<boolean> {
    const run = async (t: Executor) => {
      const p = await this.repo.previousQuote(key, t);
      if (!p) return false;
      const quote: Quote = { buy: Number(p.buy ?? p.mid), sell: Number(p.sell ?? p.mid), mid: Number(p.mid) };
      if (!(await this.repo.insertHeld(t, key, quote, p.d, actor?.id ?? null))) return false;
      await this.events.publish({ type: 'RateHeld', key, quote, fromD: p.d, reason, audit: { actor, type: 'Sửa số liệu',
        action: `Giữ số ngày ${dmyOf(p.d)} cho ${KIND_LABEL[key.kind]} ${marketName} ngày ${dmyOf(key.d)} (${reason})`, detail: { new: quote, from: p.d } } }, t);
      return true;
    };
    return ex ? run(ex) : this.db.tx(run);
  }

  insertBulk(rows: BulkRow[], flag: 'history', source: string, userId: number | null, opts?: { overwriteHistory?: boolean }) {
    return this.repo.insertBulk(rows, flag, source, userId, opts);
  }
}
