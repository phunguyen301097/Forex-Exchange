import type { SystemParams, Thresholds, Settings } from '../../../../shared/contracts/settings.js';

// Tham số hệ thống mặc định: mọi giờ chốt, chu kỳ, ngưỡng nằm ở đây và chỉnh được ở khu Quản trị.
export const DEFAULT_PARAMS: SystemParams = {
  sessions: ['11:30', '16:30'],
  p2pSnapshot: '23:59',
  liveRefreshMinutes: 10,
  historyYears: 11,
  bootYears: 2, // số năm gần nhất tải ngay khi mở ứng dụng; phần cũ hơn chỉ tải khi mở Biểu đồ, Báo cáo, Dự báo hoặc khi rảnh
  trashDays: 30, // số ngày giữ dòng tỷ giá đã xoá trong thùng rác, khôi phục được trong thời gian này
  parallelFrom: null, // ngày bắt đầu chạy song song bot với nhập tay (ĐX2); trống là chưa chạy song song
  forecast: { yearsAhead: 4, chartYearsDefault: 1, freeAfterMonths: 3, minPoints: 60, usI: 0.04, usPi: 0.028 }, // usI, usPi: giả định lãi suất, lạm phát USD cho mô hình ngang giá
  news: { lookbackHours: 72, refreshMinutes: 30, overviewItems: 5, botMinutes: 30, keepDays: 90 },
  bot: { tickMinutes: 10, lastSessionGraceMinutes: 60, keepResultDays: 60 },
  auth: { sessionHours: 10, maxFailed: 5, lockMinutes: 15, minPasswordLength: 10 },
  // xem không cần đăng nhập: mặc định tắt; giá tự do mặc định ẩn; perMinute: số lần gọi tối đa mỗi phút của một khách
  publicView: { enabled: false, perMinute: 60, keepDays: 90 },
};
export const DEFAULT_THR: Thresholds = { planWarn: 2, planBad: 5, day: 2, long: 5, mape: 5, match: 0.01, remind: '16:00', ch: ['app'], to: [] };

type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
// Gộp giá trị đã lưu với mặc định để thiếu khoá (khi thêm tham số mới) vẫn chạy.
export function mergeDeep<T extends Obj>(a: T, b: unknown): T {
  const o: Obj = { ...a };
  if (isObj(b)) for (const k in b) o[k] = isObj(a[k]) && isObj(b[k]) ? mergeDeep(a[k], b[k]) : b[k];
  return o as T;
}
const js = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
export const mergeSettings = (v: { params?: unknown; thr?: unknown } | null | undefined): Settings =>
  ({ params: mergeDeep(DEFAULT_PARAMS, js(v?.params)), thr: mergeDeep(DEFAULT_THR, js(v?.thr)) });

// Các khoá khác nhau giữa hai bản (dạng "forecast.yearsAhead"), ghi vào nhật ký thao tác.
export function diff(a: unknown, b: unknown, pre = ''): Record<string, { old: unknown; new: unknown }> {
  const A = (a || {}) as Obj, B = (b || {}) as Obj;
  const o: Record<string, { old: unknown; new: unknown }> = {};
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[k], y = B[k];
    if (x && y && typeof x === 'object' && !Array.isArray(x)) Object.assign(o, diff(x, y, pre + k + '.'));
    else if (JSON.stringify(x) !== JSON.stringify(y)) o[pre + k] = { old: x ?? null, new: y ?? null };
  }
  return o;
}
