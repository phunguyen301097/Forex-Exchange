// Quy tắc cập nhật tham số hệ thống và ngưỡng cảnh báo: phạm vi hợp lệ của từng khoá, khoá không gửi thì giữ nguyên.
import { z } from 'zod';
import type { SystemParams, Thresholds, Channel } from '../../../../shared/contracts/settings.js';
import { HM, YMD } from '../../../kernel/time.js';
import { bad } from '../../../kernel/http/errors.js';
import { parse, optInt, optNum, optMatch, looseObject } from '../../../kernel/validation.js';
import { optFlag } from '../../../../shared/contracts/schema-kit.js';

const ParamsPatch = looseObject({
  sessions: z.unknown().transform((v, ctx) => {
    if (!Array.isArray(v)) return undefined;
    const s = [...new Set(v as string[])].sort();
    if (!s.length || s.length > 4 || !s.every(t => HM.test(t))) { ctx.addIssue({ code: 'custom', message: 'Cần 1–4 giờ chốt phiên, dạng HH:MM' }); return z.NEVER; }
    return s;
  }).optional(),
  // null hoặc chuỗi rỗng: bỏ chạy song song; không gửi: giữ nguyên
  parallelFrom: z.unknown().transform((v, ctx) => {
    if (v === undefined) return undefined;
    if (v != null && v !== '' && !YMD.test(String(v))) { ctx.addIssue({ code: 'custom', message: 'Ngày bắt đầu chạy song song dạng YYYY-MM-DD' }); return z.NEVER; }
    return (v || null) as string | null;
  }).optional(),
  p2pSnapshot: optMatch(HM, 'Giờ chụp giá tự do dạng HH:MM'),
  liveRefreshMinutes: optInt(1, 120, 'Chu kỳ đọc lại Bảng điện'),
  historyYears: optInt(1, 30, 'Số năm lịch sử'),
  bootYears: optInt(1, 30, 'Số năm tải ngay khi mở'),
  trashDays: optInt(1, 3650, 'Số ngày giữ thùng rác'),
  forecast: looseObject({
    yearsAhead: optInt(1, 10, 'Số năm dự báo'),
    chartYearsDefault: optInt(0, 10, 'Năm vẽ biểu đồ dự báo'),
    freeAfterMonths: optInt(1, 24, 'Số tháng giá tự do'),
    minPoints: optInt(20, 2000, 'Số phiên tối thiểu để dự báo'),
    usI: optNum(-0.05, 0.5, 'Lãi suất USD'),
    usPi: optNum(-0.05, 0.5, 'Lạm phát USD'),
  }),
  news: looseObject({
    lookbackHours: optInt(6, 720, 'Số giờ lấy tin'),
    refreshMinutes: optInt(5, 240, 'Chu kỳ đọc lại tin'),
    overviewItems: optInt(1, 20, 'Số tin ở Tổng quan'),
    botMinutes: optInt(10, 720, 'Chu kỳ bot tin tức'),
    keepDays: optInt(7, 3650, 'Số ngày giữ tin'),
  }),
  bot: looseObject({
    tickMinutes: optInt(5, 120, 'Chu kỳ bot'),
    lastSessionGraceMinutes: optInt(0, 600, 'Thời gian đọc thêm sau phiên cuối'),
    keepResultDays: optInt(7, 3650, 'Số ngày giữ nhật ký bot'),
  }),
  auth: looseObject({
    sessionHours: optInt(1, 72, 'Thời hạn phiên đăng nhập'),
    maxFailed: optInt(3, 20, 'Số lần sai mật khẩu'),
    lockMinutes: optInt(1, 1440, 'Thời gian khoá'),
    minPasswordLength: optInt(8, 64, 'Độ dài mật khẩu'),
  }),
  publicView: looseObject({
    enabled: optFlag.optional(),
    perMinute: optInt(10, 1000, 'Số lần xem tối đa mỗi phút'),
    keepDays: optInt(7, 3650, 'Số ngày giữ thống kê lượt xem'),
  }),
});

/** Gộp phần chỉ định (bỏ khoá undefined) vào bản hiện tại. */
const over = <T extends object>(cur: T, patch: Partial<T> | undefined): T =>
  ({ ...cur, ...Object.fromEntries(Object.entries(patch || {}).filter(([, v]) => v !== undefined)) });

export function applyParamsPatch(cur: SystemParams, body: unknown): SystemParams {
  const p = parse(ParamsPatch, body) || {};
  const { forecast, news, bot, auth, publicView, ...top } = p;
  const next: SystemParams = {
    ...over(cur, top as Partial<SystemParams>),
    forecast: over(cur.forecast, forecast), news: over(cur.news, news), bot: over(cur.bot, bot), auth: over(cur.auth, auth),
    publicView: over(cur.publicView, publicView),
  };
  next.forecast.chartYearsDefault = Math.min(next.forecast.chartYearsDefault, next.forecast.yearsAhead);
  return next;
}

const CHANNELS: Channel[] = ['app', 'email', 'sms'];
const ThrPatch = looseObject({
  planWarn: optNum(0, 50, 'Mức cần theo dõi'),
  planBad: optNum(0, 50, 'Mức cần giải trình'),
  day: optNum(0, 50, 'Biến động một ngày'),
  long: optNum(0, 100, 'Biến động kỳ dài'),
  mape: optNum(0, 100, 'MAPE tối đa'),
  match: optNum(0, 10, 'Sai số coi là khớp'),
  remind: optMatch(HM, 'Giờ nhắc dạng HH:MM'),
  ch: z.unknown().transform(v => (Array.isArray(v) ? (v.filter(x => CHANNELS.includes(x)) as Channel[]) : undefined)).optional(),
  to: z.unknown().transform(v => (Array.isArray(v) ? v.map(Number) : undefined)).optional(),
});

/** activeUserIds: người nhận cảnh báo phải là tài khoản đang hoạt động. */
export function applyThresholdsPatch(cur: Thresholds, body: unknown, activeUserIds: number[]): Thresholds {
  const p = parse(ThrPatch, body) || {};
  const next: Thresholds = {
    planWarn: p.planWarn ?? cur.planWarn, planBad: p.planBad ?? cur.planBad, day: p.day ?? cur.day, long: p.long ?? cur.long, mape: p.mape ?? cur.mape, match: p.match ?? cur.match,
    remind: p.remind ?? cur.remind, ch: p.ch ?? cur.ch, to: p.to ? p.to.filter(x => activeUserIds.includes(x)) : cur.to,
  };
  if (next.planBad < next.planWarn) throw bad('Mức cần giải trình phải lớn hơn hoặc bằng mức cần theo dõi');
  return next;
}
