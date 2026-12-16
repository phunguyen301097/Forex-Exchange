// Module Lịch chạy: việc định kỳ (bot tỷ giá, bot tin tức, tự chốt dự báo, dọn dữ liệu cũ).
// Gọi từ /api/cron/tick (GitHub Actions hoặc lịch ngoài, khoá CRON_SECRET), hoặc tự chạy bù khi có người mở ứng dụng
// mà lần chạy trước đã quá hạn.
import { SchedulerCommands, type SchedulerDeps } from './application/commands.js';
import { schedulerRoutes } from './http/routes.js';

export type { SchedulerEvent } from './domain/events.js';
export type { SchedulerDeps } from './application/commands.js';

export function createSchedulerModule(deps: SchedulerDeps) {
  const c = new SchedulerCommands(deps);
  return { tick: c.tick.bind(c), tickIfStale: c.tickIfStale.bind(c), routes: schedulerRoutes(c, deps.db) };
}
