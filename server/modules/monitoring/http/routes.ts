import { route } from '../../../kernel/http/router.js';
import type { MonitoringQueries } from '../application/queries.js';

export const monitoringRoutes = (q: MonitoringQueries) => [route('GET', 'admin/overview', 'audit', () => q.overview())];
