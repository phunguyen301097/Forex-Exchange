// Tham số hệ thống (params) và ngưỡng cảnh báo (thr): lưu ở bảng setting, sửa ở Quản trị › Tham số hệ thống / Ngưỡng cảnh báo.
export interface SystemParams {
  sessions: string[];
  p2pSnapshot: string;
  liveRefreshMinutes: number;
  historyYears: number;
  bootYears: number;
  parallelFrom: string | null;
  forecast: { yearsAhead: number; chartYearsDefault: number; freeAfterMonths: number; minPoints: number; usI: number; usPi: number };
  news: { lookbackHours: number; refreshMinutes: number; overviewItems: number; botMinutes: number; keepDays: number };
  bot: { tickMinutes: number; lastSessionGraceMinutes: number; keepResultDays: number };
  auth: { sessionHours: number; maxFailed: number; lockMinutes: number; minPasswordLength: number };
}
export type Channel = 'app' | 'email' | 'sms';
export interface Thresholds {
  planWarn: number;
  planBad: number;
  day: number;
  mape: number;
  match: number;
  remind: string;
  ch: Channel[];
  to: number[];
}
export interface Settings { params: SystemParams; thr: Thresholds }

/** Thân PUT admin/settings/params: chỉ gửi khoá cần đổi. */
export type ParamsPatch = Partial<Omit<SystemParams, 'forecast' | 'news' | 'bot' | 'auth'>> & {
  forecast?: Partial<SystemParams['forecast']>; news?: Partial<SystemParams['news']>; bot?: Partial<SystemParams['bot']>; auth?: Partial<SystemParams['auth']>;
};
export type ThresholdsPatch = Partial<Thresholds>;
