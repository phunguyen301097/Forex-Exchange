// Bot tỷ giá: đến giờ chạy của từng nguồn thì đọc số, giao cho module tỷ giá lưu, thử lại theo cấu hình,
// hết số lần thử mà chưa có số thì mở cảnh báo nghiệp vụ để chuyên viên nhập bù.
// Lý do kỹ thuật (mã lỗi, bị chặn…) chỉ lưu ở bot_result, hiện ở khu Quản trị.
import { hmToMin, isWorkday, localDate, localHM, VN_TZ } from '../../../kernel/time.js';
import { KIND_LABEL, type HolidayRow, type RateKind } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { NewAlert } from '../../alerts/index.js';
import type { BotReading, ReadingSource } from '../../rates/index.js';
import type { SourceRepository } from '../infrastructure/source.repository.js';
import { readSource as realRead } from '../infrastructure/rate-readers.js';

const HAS_NUM = new Set(['ok', 'stale']);
export type RateReader = (src: { reader: string; tz: string; cur: string }) => Promise<BotReading & { status: string; reason?: string; http?: number; ms?: number; note?: string; url?: string }>;

/** Cổng sang module khác mà bot cần. */
export interface RatesBotDeps {
  settings(): Promise<Settings>;
  holidays(): Promise<HolidayRow[]>;
  hasRate(market_id: string, kind: RateKind, d: string): Promise<boolean>;
  currentFlag(market_id: string, kind: RateKind, d: string): Promise<string | null>;
  record(src: ReadingSource, r: BotReading): Promise<string>;
  openAlert(a: NewAlert): Promise<void>;
}

export interface RunOptions { trigger?: string; user?: { id: number } | null; sourceIds?: string[] | null; force?: boolean; now?: Date; read?: RateReader }

/** Lần chạy thứ 2 đến hạn khi: dòng hôm nay là số bot, đã qua giờ run_at2, và chưa có lượt thử nào kể từ run_at2.
 *  hm: phút trong ngày theo giờ nguồn; minsSinceTry: số phút từ lượt thử gần nhất của nguồn (null nếu chưa thử). */
export function secondRunDue(runAt2: string | null | undefined, hm: number, minsSinceTry: number | null, have: string | null): boolean {
  if (have !== 'auto' || !runAt2) return false;
  const t2 = hmToMin(runAt2);
  if (hm < t2) return false;
  return minsSinceTry == null || minsSinceTry > hm - t2;
}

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
      const dl = localDate(s.tz, now), hm = hmToMin(localHM(s.tz, now));
      if (s.reader === 'manual') {
        // nguồn nhập tay: đến giờ nhắc mà chưa có số thì mở cảnh báo cho chuyên viên
        const vnHm = hmToMin(localHM(VN_TZ, now));
        if (isWorkday(holidays, s.market_id, dl) && vnHm >= hmToMin(thr.remind) && !(await this.deps.hasRate(s.market_id, s.kind, dl)))
          await this.deps.openAlert({ market_id: s.market_id, kind: s.kind === 'free' ? 'free_missing' : 'missing', d: dl, level: 'warning', title: `Chưa có ${KIND_LABEL[s.kind]} ${s.market_name} hôm nay`, detail: `Đến giờ nhắc ${thr.remind} vẫn chưa nhập.`, action: 'Nhập tay' });
        continue;
      }
      if (!force) {
        if (!isWorkday(holidays, s.market_id, dl)) continue;
        if (hm < hmToMin(s.run_at)) continue;
        const have = await this.deps.currentFlag(s.market_id, s.kind, dl);
        const keepReading = (s.intra || s.kind === 'free') && hm <= (s.kind === 'free' ? hmToMin(params.p2pSnapshot) : lastSession + params.bot.lastSessionGraceMinutes);
        const lastTry = have === 'auto' || !have ? await this.repo.minutesSinceLastTry(s.id) : null;
        // Lần chạy thứ 2 trong ngày (run_at2): đọc lại một lần số bot đã có, để lấy số cập nhật sau giờ công bố đầu.
        // Số nhập tay hay số lịch sử thì không đọc lại (người nhập quyết định).
        if (have && (have !== 'auto' || !keepReading) && !secondRunDue(s.run_at2, hm, lastTry?.mins ?? null, have)) continue;
        if (lastTry && lastTry.mins < s.gap - 0.5) continue;
      }
      due.push({ s, dl });
    }
    const results = await Promise.all(due.map(async ({ s, dl }) => ({ s, dl, r: await read({ reader: s.reader, tz: s.tz, cur: s.cur }) })));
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
      const tries = (await this.repo.recentFailures(s.id)).filter(x => localDate(s.tz, new Date(x.at)) === dl).length;
      if (tries >= s.retry) {
        await this.deps.openAlert({ market_id: s.market_id, kind: s.kind === 'free' ? 'free_missing' : 'missing', d: dl, level: 'error',
          title: `Chưa có ${KIND_LABEL[s.kind]} ${s.market_name} hôm nay`,
          detail: `Hệ thống chưa nhận được số từ ${s.name} sau ${tries} lần thử. Chuyên viên nhập bù để có số hôm nay; bộ phận kỹ thuật đã được báo.`,
          action: s.kind === 'free' ? 'Nhập tay' : 'Nhập bù' });
      }
    }
    const summary = { due: due.length, ok, bad };
    await this.repo.finishRun(runId, summary);
    return { runId, ...summary, results: results.map(({ s, r }) => ({ id: s.id, status: r.status, reason: r.reason || '', buy: r.buy ?? null, sell: r.sell ?? null })) };
  }
}
