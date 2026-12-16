import { route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { NewsQuery } from '../../../../shared/contracts/inputs.js';
import type { NewsQueries } from '../application/queries.js';

export const newsRoutes = (q: NewsQueries) => [
  route('GET', 'news', 'view', ({ query }) => q.list(parse(NewsQuery, query).hours)),
  route('GET', 'admin/bot/news', 'audit', () => q.sources()),
];
