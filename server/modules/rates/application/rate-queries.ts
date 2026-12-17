// Query của module tỷ giá: bảng điện hôm nay, lịch sử cũ hơn khoảng tải ban đầu, độ phủ dữ liệu.
import { addDaysYmd, hmToMin, isWorkday, lastWorkday, localDate, localHM, VN_TZ, zonedInstant } from '../../../kernel/time.js';
import { kindsOf } from '../../../../shared/contracts/catalog.js';
import type { CatalogSnapshot } from '../../catalog/index.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { HolidayRow, Market } from '../../../../shared/contracts/catalog.js';
import { groupRates, windows } from '../domain/rate.js';
import type { RateRepository } from '../infrastructure/rate.repository.js';

/** Cổng sang module khác mà query cần. */
export interface RateQueryDeps {
  catalog(): Promise<CatalogSnapshot>;
  settings(): Promise<Settings>;
  markets(): Promise<Market[]>;
  holidays(): Promise<HolidayRow[]>;
  /** Chạy bù bot ở nền khi lần chạy trước đã quá hạn (dự phòng khi lịch ngoài không gọi). */
  tickIfStale(): Promise<unknown>;
}

const js = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);

export class RateQueries {
  constructor(private readonly repo: RateRepository, private readonly deps: RateQueryDeps) {}

  /** Bảng điện: số hôm nay, tham chiếu (số ngày có số liền trước), các lần số đổi trong ngày, giờ chốt phiên theo giờ nước sở tại.
   *  Hai lượt tới CSDL: danh mục (một câu), rồi MỘT câu lấy cùng lúc dữ liệu của mọi thị trường.
   *  tick = false: không chạy bù bot (lượt xem không đăng nhập không được làm bot đọc nguồn ngoài). */
  async today(waitUntil: (p: Promise<unknown>) => void, tick = true) {
    if (tick) waitUntil(this.deps.tickIfStale().catch(e => console.error('[tick]', e)));
    const { params, holidays, markets, sources, lastRatesRun } = await this.deps.catalog();
    const now = new Date();
    const keys: { market_id: string; kind: 'listed' | 'free'; d: string; akind: string }[] = [], rows: { m: Market; work: boolean; row: any }[] = [];
    for (const m of markets) {
      // Nguồn công bố trễ (lag ngày, vd Peru: số ngày n+1 là tỷ giá ngày n) thì bảng điện xét ngày đích = ngày địa phương trừ lag.
      const lag = sources.find(x => x.market_id === m.id && x.kind === 'listed')?.lag || 0;
      const dl = addDaysYmd(localDate(m.tz, now), -lag), work = isWorkday(holidays, m.id, dl), d = lastWorkday(holidays, m.id, dl);
      rows.push({ m, work, row: { id: m.id, localDate: dl, day: d, workday: work, sessions: params.sessions.map(s => ({ time: s, at: zonedInstant(d, s, m.tz).toISOString() })) } });
      for (const kind of kindsOf(m)) keys.push({ market_id: m.id, kind, d, akind: kind === 'free' ? 'free_missing' : 'missing' });
    }
    const cells = keys.length ? await this.repo.boardCells(keys) : [];
    const cell = new Map(cells.map(c => [c.market_id + '|' + c.kind, c]));
    const out = [];
    for (const { m, work, row } of rows) {
      for (const kind of kindsOf(m)) {
        const s = sources.find(x => x.market_id === m.id && x.kind === kind);
        const c: any = cell.get(m.id + '|' + kind) || {};
        const cur = js(c.cur) || null, ref = js(c.ref) || null, ticks = (js(c.ticks) || []).map((t: any) => ({ ...t, at: new Date(t.at).toISOString() }));
        if (cur?.updated_at) cur.updated_at = new Date(cur.updated_at).toISOString();
        const st = !work && cur ? 'noquote' : cur ? (cur.flag === 'manual' ? 'manual' : cur.flag === 'held' ? 'held' : 'ok') : c.missing ? 'missing' : !work ? 'noquote'
          : hmToMin(localHM(m.tz, now)) < hmToMin(s?.run_at || '00:00') ? 'pending' : s?.reader === 'manual' ? 'wait_manual' : 'pending';
        row[kind] = { status: st, cur, ref, ticks, source: s?.name || null, runAt: s?.run_at || null };
      }
      out.push(row);
    }
    return { now: now.toISOString(), lastRun: lastRatesRun ? new Date(lastRatesRun).toISOString() : null, refreshMinutes: params.liveRefreshMinutes, markets: out };
  }

  /** Tỷ giá cũ hơn khoảng tải ban đầu (từ đầu khoảng lịch sử tới trước bootFrom), cho Biểu đồ, Báo cáo, Dự báo. */
  async history() {
    const { params } = await this.deps.settings();
    const { start, bootFrom } = windows(params, localDate(VN_TZ));
    return { from: start, to: bootFrom, rates: groupRates(bootFrom > start ? await this.repo.range(start, bootFrom) : []) };
  }

  /** Xuất lịch sử (Báo cáo, Dự báo): số đã lưu trong khoảng [from, to], không giới hạn theo historyYears.
   *  Bỏ trống from/to là toàn bộ lịch sử. Trả cả ngày có số đầu và cuối để trình duyệt dựng file. */
  async exportRange(from: string | null, to: string | null) {
    const today = localDate(VN_TZ);
    const a = from || '1900-01-01', b = to && to < today ? to : today;
    if (a > b) return { from: a, to: b, rates: {} };
    const rows = await this.repo.range(a, addDaysYmd(b, 1));
    return { from: rows.length ? rows[0].d : a, to: rows.length ? rows[rows.length - 1].d : b, rates: groupRates(rows) };
  }

  /** Quản trị › Dữ liệu lịch sử: độ phủ theo thị trường và số ngày làm việc thiếu số trong 365 ngày. */
  async coverage(sampleAllowed: boolean) {
    const today = localDate(VN_TZ);
    const markets = await this.deps.markets();
    const holidays = await this.deps.holidays();
    const cov = await this.repo.coverage();
    const days = await this.repo.daysSince(addDaysYmd(today, -366));
    const have = new Set(days.map(r => r.market_id + '|' + r.kind + '|' + r.d));
    const out = [];
    for (const m of markets) for (const kind of kindsOf(m)) {
      const c = cov.find(x => x.market_id === m.id && x.kind === kind);
      let miss = 0;
      if (c) for (let d = c.d0 > addDaysYmd(today, -365) ? c.d0 : addDaysYmd(today, -365); d < today; d = addDaysYmd(d, 1)) if (isWorkday(holidays, m.id, d) && !have.has(m.id + '|' + kind + '|' + d)) miss++;
      out.push({ market_id: m.id, kind, d0: c?.d0 || null, d1: c?.d1 || null, n: c?.n || 0, hist: c?.hist || 0, auto: c?.auto || 0, manual: c?.manual || 0, miss365: c ? miss : null });
    }
    const imports = await this.repo.imports();
    return { coverage: out, imports, sampleAllowed };
  }

  range(from: string, to: string) { return this.repo.range(from, to); }
  series(marketId: string, kind: 'listed' | 'free' = 'listed') { return this.repo.series(marketId, kind); }
  autoListedSince(from: string) { return this.repo.autoListedSince(from); }
  /** Số của ngày có số liền trước ngày d (tham chiếu khi nhập tay). */
  previous(market_id: string, kind: 'listed' | 'free', d: string) { return this.repo.previous({ market_id, kind, d }); }
  flagsSince(from: string) { return this.repo.flagsSince(from); }
  exists(market_id: string, kind: 'listed' | 'free', d: string) { return this.repo.exists({ market_id, kind, d }); }
  /** Trạng thái dòng số với lịch đọc của bot: null nếu bot chưa đọc được số cho ngày đó (kể cả khi đã có số nhập tay tạm),
   *  'history' nếu là số lịch sử (bot không đọc), 'auto' nếu bot đã đọc được (số nhập tay sau đó vẫn có thể bị số mới thay). */
  async botStateOf(market_id: string, kind: 'listed' | 'free', d: string): Promise<'auto' | 'history' | null> {
    const cur = await this.repo.current({ market_id, kind, d });
    if (!cur) return null;
    if (cur.flag === 'history') return 'history';
    if (cur.flag === 'held' || (cur.flag === 'manual' && cur.bot_mid == null)) return null;
    return 'auto';
  }
}
