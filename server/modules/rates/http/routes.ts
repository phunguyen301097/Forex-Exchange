import { route, type Route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { bad } from '../../../kernel/http/errors.js';
import { YMD } from '../../../../shared/contracts/schema-kit.js';
import { ImportHistoryInput } from '../../../../shared/contracts/inputs.js';
import type { RateQueries } from '../application/rate-queries.js';
import { sampleAllowed, type HistoryData } from '../application/history-data.js';

export const rateRoutes = (q: RateQueries, history: HistoryData): Route[] => [
  route('GET', 'rates/today', 'view', ({ waitUntil }) => q.today(waitUntil)),
  route('GET', 'rates/history', 'view', () => q.history()),
  route('GET', 'rates/export', 'view', ({ query }) => q.exportRange(ymdOrNull(query.from), ymdOrNull(query.to))),
  route('GET', 'admin/history', 'audit', () => q.coverage(sampleAllowed())),
  route('POST', 'admin/history/import', 'audit', ({ user, body, ip }) => history.import(user, parse(ImportHistoryInput, body), ip)),
  route('POST', 'admin/history/sample', 'audit', ({ user, ip }) => history.loadSample(user, ip)),
];

const ymdOrNull = (v: string | undefined) => {
  if (!v) return null;
  if (!YMD.test(v)) throw bad('Ngày phải có dạng YYYY-MM-DD');
  return v;
};
