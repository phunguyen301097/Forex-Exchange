// Module Nhập tay (TN13, ĐX1, ĐX2): chuyên viên nhập hoặc sửa số, lưu vết số cũ, số mới, lý do;
// nhập số đối chiếu khi chạy song song bot với nhập tay.
import type { AuditTrail } from '../../kernel/audit.js';
import type { Database, Executor } from '../../kernel/db/database.js';
import { one } from '../../kernel/db/database.js';
import type { EventBus } from '../../kernel/events/event-bus.js';
import { HttpError, bad } from '../../kernel/http/errors.js';
import { route, type CurrentUser } from '../../kernel/http/router.js';
import { addDaysYmd, dmyOf, isWorkday, localDate, VN_TZ, YMD } from '../../kernel/time.js';
import { parse, posNum } from '../../kernel/validation.js';
import { z } from 'zod';
import { KIND_LABEL, type HolidayRow, type Market } from '../../../shared/contracts/catalog.js';
import type { Settings } from '../../../shared/contracts/settings.js';
import { deviation, MANUAL_CONFIRM_RATIO, type RateEvent, type RatesModule } from '../rates/index.js';
import type { ParallelCell, ParallelView } from '../../../shared/contracts/parallel.js';

class EditRepository {
  constructor(private readonly db: Executor) {}
  async insert(t: Executor, e: { userId: number; userName: string; market_id: string; kind: string; d: string; old: { buy: number; sell: number; mid: number } | null; buy: number; sell: number; mid: number; reason: string }) {
    await t.query(`insert into rate_edit(user_id, user_name, market_id, kind, d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [e.userId, e.userName, e.market_id, e.kind, e.d, e.old?.buy ?? null, e.old?.sell ?? null, e.old?.mid ?? null, e.buy, e.sell, e.mid, e.reason]);
  }
  list() { return this.db.query(`select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200`); }
  previousMid(market_id: string, kind: string, d: string) {
    return one<{ mid: number }>(this.db, `select mid from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [market_id, kind, d]);
  }
  async upsertParallel(market_id: string, d: string, buy: number, sell: number, userId: number) {
    await this.db.query(`insert into parallel_entry(market_id, kind, d, buy, sell, mid, user_id) values ($1,'listed',$2,$3,$4,$5,$6)
    on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, user_id = excluded.user_id, at = now()`, [market_id, d, buy, sell, (buy + sell) / 2, userId]);
  }
  parallelSince(from: string) { return this.db.query<{ market_id: string; d: string; buy: number; sell: number; mid: number }>(`select market_id, d::text as d, buy, sell, mid from parallel_entry where kind = 'listed' and d >= $1`, [from]); }
  botListedSince(from: string) {
    return this.db.query<{ market_id: string; d: string; mid: number }>(`select s.market_id, r.src_date::text as d, (array_agg((r.buy + r.sell) / 2 order by r.at desc))[1] as mid
    from bot_result r join source s on s.id = r.source_id where s.kind = 'listed' and r.status in ('ok', 'stale') and r.src_date >= $1 group by s.market_id, r.src_date`, [from]);
  }
}

// Thân yêu cầu nhập tay: mua, bán (giá bán không thấp hơn giá mua). Giá tự do có thể gửi một số (value).
const BuySell = z.object({ buy: posNum('Giá mua'), sell: posNum('Giá bán') });
const ManualQuote = BuySell.refine(v => v.sell >= v.buy, { message: 'Giá bán không được thấp hơn giá mua' });
const FreeValue = posNum('Giá tự do');

export function createManualEntryModule(deps: {
  db: Database; audit: AuditTrail; events: EventBus<RateEvent>; rates: RatesModule;
  market(id: unknown): Promise<Market | null>; markets(): Promise<Market[]>; holidays(): Promise<HolidayRow[]>; settings(): Promise<Settings>;
}) {
  const repo = new EditRepository(deps.db);

  /** Command: nhập tay hoặc sửa số. Chỉ Chuyên viên P.ĐTTC. Ghi số, nến, vết sửa, đóng cảnh báo và nhật ký trong một giao dịch. */
  async function manual(user: CurrentUser, body: any, ip: string | null) {
    const m = await deps.market(body?.market);
    if (!m) throw bad('Không có thị trường này');
    const kind = body.kind === 'free' ? 'free' : 'listed';
    if (kind === 'free' && !m.has_free) throw bad(`${m.name} không theo dõi giá tự do`);
    const d: string = body.d || localDate(m.tz);
    if (!YMD.test(d)) throw bad('Ngày không hợp lệ');
    if (d > localDate(m.tz)) throw bad('Không nhập số cho ngày trong tương lai');
    const reason = String(body.reason || '').trim();
    if (reason.length < 3) throw bad('Cần ghi nguồn lấy số và lý do');
    const { buy, sell } = kind === 'free' && body.value != null ? (v => ({ buy: v, sell: v }))(parse(FreeValue, body.value)) : parse(ManualQuote, { buy: body.buy, sell: body.sell });
    const mid = (buy + sell) / 2;
    const prev = await repo.previousMid(m.id, kind, d);
    if (prev && deviation(mid, prev.mid) > MANUAL_CONFIRM_RATIO && !body.confirm)
      throw new HttpError(409, `Số mới lệch ${(deviation(mid, prev.mid) * 100).toFixed(1).replace('.', ',')}% so với ngày có số liền trước. Kiểm tra lại, nếu đúng thì xác nhận để lưu.`, { confirm: true });
    const key = { market_id: m.id, kind, d } as const, quote = { buy, sell, mid };
    await deps.db.tx(async t => {
      const old = await deps.rates.commands.writeManual(t, key, quote, user.id);
      await repo.insert(t, { userId: user.id, userName: user.name, ...key, old, ...quote, reason });
      await deps.events.publish({ type: 'RateManuallyEdited', key, quote, old, userId: user.id }, t);
      await deps.audit.record({ actor: user, type: 'Sửa số liệu', action: `Nhập tay ${KIND_LABEL[kind]} ${m.name} ngày ${dmyOf(d)}`, detail: { old: old || null, new: quote, reason }, ip }, t);
    });
    return { ok: true, d };
  }

  /** Query: đối chiếu chạy song song (ĐX2), số bot đọc được so với số chuyên viên nhập song song. */
  async function parallel(): Promise<ParallelView> {
    const { params, thr } = await deps.settings();
    const from = params.parallelFrom;
    if (!from) return { from: null, days: [], cells: {}, match: thr.match };
    const to = localDate(VN_TZ);
    const holidays = await deps.holidays();
    const markets = await deps.markets();
    const bot = await repo.botListedSince(from);
    const auto = await deps.rates.queries.autoListedSince(from);
    const man = await repo.parallelSince(from);
    const days: string[] = [];
    for (let d = from; d <= to; d = addDaysYmd(d, 1)) if (![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) days.push(d);
    const key = (a: string, b: string) => a + '|' + b;
    const B = new Map([...auto.map(r => [key(r.market_id, r.d), r.mid] as const), ...bot.map(r => [key(r.market_id, r.d), r.mid] as const)]);
    const H = new Map(man.map(r => [key(r.market_id, r.d), r]));
    const cells: ParallelView['cells'] = {};
    for (const m of markets) cells[m.id] = days.map((d): ParallelCell => {
      if (!isWorkday(holidays, m.id, d)) return { s: 'off' };
      const b = B.get(key(m.id, d)), h = H.get(key(m.id, d));
      if (b == null || !h) return { s: 'm', bot: b ?? null, man: h?.mid ?? null };
      const dev = Math.abs(b / h.mid - 1) * 100;
      return { s: dev <= thr.match ? 'k' : 'x', bot: b, man: h.mid, dev };
    });
    return { from, days, cells, match: thr.match };
  }

  /** Command: nhập số đối chiếu chạy song song. */
  async function parallelEntry(user: CurrentUser, body: any, ip: string | null) {
    const m = await deps.market(body?.market);
    if (!m) throw bad('Không có thị trường này');
    if (!YMD.test(body.d || '') || body.d > localDate(m.tz)) throw bad('Ngày không hợp lệ');
    const { buy, sell } = parse(BuySell, { buy: body.buy, sell: body.sell });
    await repo.upsertParallel(m.id, body.d, buy, sell, user.id);
    await deps.audit.record({ actor: user, type: 'Sửa số liệu', action: `Nhập số đối chiếu chạy song song ${m.name} ngày ${dmyOf(body.d)}`, detail: { buy, sell }, ip });
    return { ok: true };
  }

  return {
    routes: [
      route('POST', 'rates/manual', 'editRates', ({ user, body, ip }) => manual(user, body, ip)),
      route('GET', 'rates/edits', 'view', () => repo.list()),
      route('GET', 'parallel', 'view', () => parallel()),
      route('POST', 'parallel', 'editRates', ({ user, body, ip }) => parallelEntry(user, body, ip)),
    ],
  };
}
