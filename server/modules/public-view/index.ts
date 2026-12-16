// Module Xem không cần đăng nhập: API public/* chỉ trả dữ liệu Bảng điện, Biểu đồ (đã lọc) và Tin tức,
// bật/tắt và giới hạn tần suất bằng tham số publicView; đếm lượt xem ẩn danh.
import type { Executor } from '../../kernel/db/database.js';
import { HitRepository } from './infrastructure/hit.repository.js';
import { PublicViewQueries, type PublicViewDeps } from './application/queries.js';
import { publicViewRoutes } from './http/routes.js';

export function createPublicViewModule(deps: PublicViewDeps & { db: Executor }) {
  const hits = new HitRepository(deps.db);
  return {
    routes: publicViewRoutes(new PublicViewQueries(hits, deps)),
    /** Dọn bộ đếm cũ (lịch chạy gọi cùng lúc dọn dữ liệu khác). */
    purge: (keepDays: number) => hits.purge(keepDays),
  };
}
