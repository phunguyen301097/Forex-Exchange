import { route, type Route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { NewsQuery, PublicViewStatsQuery } from '../../../../shared/contracts/inputs.js';
import type { PublicViewQueries } from '../application/queries.js';

// API công khai (không cần đăng nhập) chỉ có ở đây; mỗi route tự kiểm tra công tắc và giới hạn tần suất.
export const publicViewRoutes = (q: PublicViewQueries): Route[] => [
  route('GET', 'public/bootstrap', 'public', ({ ip }) => q.bootstrap(ip)),
  route('GET', 'public/rates/today', 'public', ({ ip }) => q.today(ip)),
  route('GET', 'public/rates/history', 'public', ({ ip }) => q.history(ip)),
  route('GET', 'public/news', 'public', ({ ip, query }) => q.news(ip, parse(NewsQuery, query).hours)),
  route('GET', 'admin/public-view/stats', 'config', ({ query }) => q.stats(parse(PublicViewStatsQuery, query).days)),
];
