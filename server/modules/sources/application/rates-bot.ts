// Bot tỷ giá: đến giờ chạy của từng nguồn thì đọc số, giao cho module tỷ giá lưu, thử lại theo cấu hình,
// hết số lần thử mà chưa có số thì mở cảnh báo nghiệp vụ để chuyên viên nhập bù.
// Lý do kỹ thuật (mã lỗi, bị chặn…) chỉ lưu ở bot_result, hiện ở khu Quản trị.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import { addDaysYmd, hmToMin, isWorkday, localDate, localHM, VN_TZ } from '../../../kernel/time.js';
import type { HolidayRow, RateKind } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { BotReading, ReadingSource } from '../../rates/index.js';
import type { SourceRepository } from '../infrastructure/source.repository.js';
import { readSource as realRead } from '../infrastructure/rate-readers.js';
import { HAS_NUM, botGaveUp, remindMissing, secondRunDue } from '../domain/schedule.js';
import type { SourceEvent } from '../domain/events.js';
export { secondRunDue } from '../domain/schedule.js';
export type RateReader = (src: { reader: string; tz: string; cur: string; opts?: Record<string, unknown> | null }) => Promise<BotReading & { status: string; reason?: string; http?: number; ms?: number; note?: string; url?: string }>;

/** Cổng sang module khác mà bot cần. */
export interface RatesBotDeps {
  settings(): Promise<Settings>;
  holidays(): Promise<HolidayRow[]>;
  hasRate(market_id: string, kind: RateKind, d: string): Promise<boolean>;
  /** null: bot chưa đọc được số ngày đó (kể cả có số nhập tay tạm); 'auto': đã đọc được; 'history': số lịch sử, không đọc. */
  currentFlag(market_id: string, kind: RateKind, d: string): Promise<string | null>;
  record(src: ReadingSource, r: BotReading): Promise<string>;
  /** Quá hạn nhập bù mà ngày đó vẫn chưa có số: giữ số ngày gần nhất (module tỷ giá ghi, phát RateHeld). */
  hold(src: ReadingSource, d: string): Promise<boolean>;
  /** Phát RateMissing (module cảnh báo nghe để mở cảnh báo thiếu số). */
  events: EventPublisher<SourceEvent>;
  db: Executor;
}

export interface RunOptions { trigger?: string; user?: { id: number } | null; sourceIds?: string[] | null; force?: boolean; now?: Date; read?: RateReader }

export class RatesBot {
  constructor(private readonly repo: SourceRepository, private readonly deps: RatesBotDeps) {}

  /** Một lượt chạy. force: bỏ qua giờ chạy, ngày nghỉ và khoảng cách thử lại (nút "Chạy ngay" của Quản trị). */
  async run({ trigger = 'cron', user = null, sourceIds = null, force = false, now = new Date(), read = realRead as RateReader }: RunOptions = {}) {
    const { params, thr } = await this.deps.settings();
    const holidays = await this.deps.holidays();
    const all = await this.repo.listWithMarket();
    const srcs = sourceIds ? all.filter(r => sourceIds.includes(r.id)) : all;
    const lastSession = Math.max(...params.sessions.map(hmToMin));
    const runId = await this.repo.startRun('rates', trigger, user?.id || null);
    const due: { s: (typeof srcs)[number]; dl: string }[] = [];
    for (const s of srcs) {
      if (!s.enabled && !force) continue;
      // Ngày của số cần lấy: lùi lag ngày (vd Peru lag 1: số công bố hôm nay là tỷ giá hôm qua)
      const dl = addDaysYmd(localDate(s.tz, now), -(s.lag || 0)), hm = hmToMin(localHM(s.tz, now));
      if (s.reader === 'manual') {
        // nguồn nhập tay: đến giờ nhắc mà chưa có số thì mở cảnh báo cho chuyên viên
        const vnHm = hmToMin(localHM(VN_TZ, now));
        if (isWorkday(holidays, s.market_id, dl) && vnHm >= hmToMin(thr.remind) && !(await this.deps.hasRate(s.market_id, s.kind, dl)))
          await this.deps.events.publish(remindMissing(s, dl, thr.remind), this.deps.db);
        continue;
      }
      if (!force) {
        if (!isWorkday(holidays, s.market_id, dl)) continue;
        if (hm < hmToMin(s.run_at)) continue;
        const have = await this.deps.currentFlag(s.market_id, s.kind, dl);
        const keepReading = (s.intra || s.kind === 'free') && hm <= (s.kind === 'free' ? hmToMin(params.p2pSnapshot) : lastSession + params.bot.lastSessionGraceMinutes);
        const lastTry = have === 'auto' || !have ? await this.repo.minutesSinceLastTry(s.id) : null;
        // Lần chạy thứ 2 trong ngày (run_at2): đọc lại một lần, để lấy số cập nhật sau giờ công bố đầu. Áp dụng cả khi
        // chuyên viên đã nhập tay (số mới của nguồn sẽ thay, xem rates/domain botDecision). Số lịch sử thì không đọc.
        // Nhập tay khi bot chưa đọc được (have = null) thì bot vẫn thử tiếp như chưa có số.
        if (have && (have !== 'auto' || !keepReading) && !secondRunDue(s.run_at2, hm, lastTry?.mins ?? null, have)) continue;
        if (lastTry && lastTry.mins < s.gap - 0.5) continue;
      }
      due.push({ s, dl });
    }
    const results = await Promise.all(due.map(async ({ s, dl }) => ({ s, dl, r: await read({ reader: s.reader, tz: s.tz, cur: s.cur, opts: s.opts }) })));
    let ok = 0, bad = 0;
    for (const { s, dl, r } of results) {
      await this.repo.insertResult(runId, s.id, r);
      if (HAS_NUM.has(r.status)) {
        ok++;
        await this.deps.record(s, r);
        continue;
      }
      bad++;
      if (await this.deps.hasRate(s.market_id, s.kind, dl)) continue;
      const tries = (await this.repo.recentFailures(s.id)).filter(x => addDaysYmd(localDate(s.tz, new Date(x.at)), -(s.lag || 0)) === dl).length;
      if (tries >= s.retry) await this.deps.events.publish(botGaveUp(s, dl, tries), this.deps.db);
    }
    // Quá hạn nhập bù (theo từng nguồn, giờ địa phương) mà ngày làm việc vẫn chưa có số: giữ số ngày gần nhất.
    // Bot đọc được muộn hoặc chuyên viên nhập sau đó thì số mới thay số giữ.
    let held = 0;
    for (const s of srcs) {
      if (!s.enabled) continue;
      const d = addDaysYmd(localDate(s.tz, now), -(s.lag || 0));
      if (!isWorkday(holidays, s.market_id, d) || hmToMin(localHM(s.tz, now)) < hmToMin(s.deadline || '23:59')) continue;
      if (await this.deps.hasRate(s.market_id, s.kind, d)) continue;
      if (await this.deps.hold(s, d)) held++;
    }
    const summary = { due: due.length, ok, bad, held };
    await this.repo.finishRun(runId, summary);
    return { runId, ...summary, results: results.map(({ s, r }) => ({ id: s.id, status: r.status, reason: r.reason || '', buy: r.buy ?? null, sell: r.sell ?? null })) };
  }
}
