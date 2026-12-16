import { route, type Route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { ImportHistoryInput } from '../../../../shared/contracts/inputs.js';
import type { RateQueries } from '../application/rate-queries.js';
import { sampleAllowed, type HistoryData } from '../application/history-data.js';

export const rateRoutes = (q: RateQueries, history: HistoryData): Route[] => [
  route('GET', 'rates/today', 'view', ({ waitUntil }) => q.today(waitUntil)),
  route('GET', 'rates/history', 'view', () => q.history()),
  route('GET', 'admin/history', 'audit', () => q.coverage(sampleAllowed())),
  route('POST', 'admin/history/import', 'audit', ({ user, body, ip }) => history.import(user, parse(ImportHistoryInput, body), ip)),
  route('POST', 'admin/history/sample', 'audit', ({ user, ip }) => history.loadSample(user, ip)),
];
