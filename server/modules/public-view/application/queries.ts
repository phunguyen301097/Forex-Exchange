// Query của chế độ xem không cần đăng nhập. Mỗi lần gọi: kiểm tra công tắc, giới hạn tần suất, rồi lấy dữ liệu
// qua cổng của module tỷ giá và lọc bằng domain/policy.ts. Không ghi gì ngoài bộ đếm lượt xem.
import { HttpError } from '../../../kernel/http/errors.js';
import { addDaysYmd, localDate, VN_TZ } from '../../../kernel/time.js';
import type { HolidayRow, Market } from '../../../../shared/contracts/catalog.js';
import type { GroupedRates, RatesHistory, RatesToday } from '../../../../shared/contracts/rates.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { NewsList } from '../../../../shared/contracts/news.js';
import type { PublicBootstrap, PublicRatesHistory, PublicRatesToday, PublicViewStats } from '../../../../shared/contracts/public.js';
import { publicBoard, publicParams, publicRates } from '../domain/policy.js';
import { visitorId, type HitRepository } from '../infrastructure/hit.repository.js';

/** Cổng sang module khác. */
export interface PublicViewDeps {
  settings(): Promise<Settings>;
  catalog(): Promise<{ markets: Market[]; holidays: HolidayRow[] }>;
  /** Bảng điện, không chạy bù bot. */
  today(): Promise<RatesToday>;
  history(): Promise<RatesHistory>;
  /** Tỷ giá đã gom theo thị trường từ ngày from. */
  ratesFrom(from: string): Promise<GroupedRates>;
  /** Nến trong ngày của thị trường cập nhật nhiều lần trong ngày. */
  dayCandles(from: string): Promise<Record<string, Record<string, number[]>>>;
  windows(params: Settings['params'], today: string): { start: string; bootFrom: string };
  firstRate(): Promise<string | null>;
  /** Tin tức (tin báo chí công khai, cùng danh sách trang Tin tức nội bộ). */
  news(hours?: number): Promise<NewsList>;
}

// Công tắc tắt: trả đúng lỗi như khi gọi API nội bộ mà chưa đăng nhập, không để lộ là có chế độ xem công khai.
const closed = () => new HttpError(401, 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại');

export class PublicViewQueries {
  constructor(private readonly hits: HitRepository, private readonly deps: PublicViewDeps) {}

  /** Công tắc và giới hạn tần suất; open: lượt mở trang. */
  private async gate(ip: string | null, open: boolean) {
    const s = await this.deps.settings();
    const pv = s.params.publicView;
    if (!pv.enabled) throw closed();
    const n = await this.hits.hit(visitorId(ip), open, pv.perMinute);
    if (n > pv.perMinute) throw new HttpError(429, 'Bạn mở trang quá nhanh, vui lòng thử lại sau ít phút', { retryAfter: 60 });
    return s;
  }

  async bootstrap(ip: string | null): Promise<PublicBootstrap> {
    const { params } = await this.gate(ip, true);
    const today = localDate(VN_TZ);
    const { start, bootFrom } = this.deps.windows(params, today);
    const [cat, rates, ohlc, first] = await Promise.all([this.deps.catalog(), this.deps.ratesFrom(bootFrom), this.deps.dayCandles(addDaysYmd(today, -400)), this.deps.firstRate()]);
    return {
      env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
      serverNow: new Date().toISOString(), today, start,
      loaded: { from: bootFrom, hasOlder: !!first && first < bootFrom && bootFrom > start },
      params: publicParams(params), markets: cat.markets, holidays: cat.holidays, rates: publicRates(rates), ohlc,
    };
  }

  async today(ip: string | null): Promise<PublicRatesToday> {
    await this.gate(ip, false);
    return publicBoard(await this.deps.today());
  }

  async history(ip: string | null): Promise<PublicRatesHistory> {
    await this.gate(ip, false);
    const h = await this.deps.history();
    return { from: h.from, to: h.to, rates: publicRates(h.rates) };
  }

  async news(ip: string | null, hours?: number): Promise<NewsList> {
    await this.gate(ip, false);
    return this.deps.news(hours);
  }

  /** Quản trị: lượt xem ẩn danh theo ngày. */
  async stats(days: number): Promise<PublicViewStats> {
    return { days: await this.hits.stats(days) };
  }
}
