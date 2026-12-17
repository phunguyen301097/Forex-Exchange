import { route, type Route } from '../../../kernel/http/router.js';
import { parse } from '../../../kernel/validation.js';
import { bad } from '../../../kernel/http/errors.js';
import { YMD } from '../../../../shared/contracts/schema-kit.js';
import { DeleteRatesInput, ImportHistoryInput, RateFilterInput, RestoreTrashInput, RowHistoryQuery, SaveRateInput, ScaleRatesInput, UndoBatchInput } from '../../../../shared/contracts/inputs.js';
import type { DataAdmin } from '../application/data-admin.js';
import type { RateQueries } from '../application/rate-queries.js';
import { sampleAllowed, type HistoryData } from '../application/history-data.js';

export const rateRoutes = (q: RateQueries, history: HistoryData, data: DataAdmin): Route[] => [
  route('GET', 'rates/today', 'view', ({ waitUntil }) => q.today(waitUntil)),
  route('GET', 'rates/history', 'view', () => q.history()),
  route('GET', 'rates/export', 'view', ({ query }) => q.exportRange(ymdOrNull(query.from), ymdOrNull(query.to))),
  route('GET', 'admin/history', 'audit', () => q.coverage(sampleAllowed())),
  route('POST', 'admin/history/import', 'audit', ({ user, body, ip }) => history.import(user, parse(ImportHistoryInput, body), ip)),
  route('POST', 'admin/history/sample', 'audit', ({ user, ip }) => history.loadSample(user, ip)),
  // Quản lý dữ liệu tỷ giá: chỉ Quản trị (manageData)
  route('GET', 'admin/data/rates', 'manageData', ({ query }) => data.browse(parse(RateFilterInput, query))),
  route('GET', 'admin/data/rates/export', 'manageData', ({ query }) => data.exportRows(parse(RateFilterInput, query))),
  route('GET', 'admin/data/rates/history', 'manageData', ({ query }) => data.rowHistory(parse(RowHistoryQuery, query))),
  route('POST', 'admin/data/rates', 'manageData', ({ user, body, ip }) => data.save(user, parse(SaveRateInput, body), ip)),
  route('POST', 'admin/data/rates/delete', 'manageData', ({ user, body, ip }) => data.remove(user, parse(DeleteRatesInput, body), ip)),
  route('POST', 'admin/data/rates/scale', 'manageData', ({ user, body, ip }) => data.scale(user, parse(ScaleRatesInput, body), ip)),
  route('GET', 'admin/data/trash', 'manageData', ({ query }) => { const f = parse(RateFilterInput, query); return data.trashList(f.page, f.size); }),
  route('POST', 'admin/data/trash/restore', 'manageData', ({ user, body, ip }) => data.restore(user, parse(RestoreTrashInput, body), ip)),
  route('GET', 'admin/data/batches/:id', 'manageData', ({ params }) => data.batch(batchId(params.id))),
  route('POST', 'admin/data/batches/:id/undo', 'manageData', ({ user, params, body, ip }) => data.undoBatch(user, batchId(params.id), parse(UndoBatchInput, body).reason, ip)),
];

const batchId = (v: string | undefined) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw bad('Mã lần nạp không hợp lệ');
  return n;
};

const ymdOrNull = (v: string | undefined) => {
  if (!v) return null;
  if (!YMD.test(v)) throw bad('Ngày phải có dạng YYYY-MM-DD');
  return v;
};
