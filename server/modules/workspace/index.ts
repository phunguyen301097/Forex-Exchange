// Module Không gian làm việc: read model "dữ liệu ban đầu" (GET bootstrap) mà giao diện tải một lần khi mở.
// Đây là phía đọc của CQRS: gom dữ liệu nhiều module bằng vài câu SQL chạy song song, không qua tầng command.
// Chỉ gồm tỷ giá bootYears năm gần nhất; phần cũ hơn lấy qua rates/history khi trang cần.
import type { Executor, Row } from '../../kernel/db/database.js';
import { route, type CurrentUser } from '../../kernel/http/router.js';
import { addDaysYmd, localDate, VN_TZ } from '../../kernel/time.js';
import type { CatalogSnapshot } from '../catalog/index.js';
import { groupRates, windows } from '../rates/index.js';

export interface WorkspaceDeps {
  db: Executor;
  catalog(): Promise<CatalogSnapshot>;
  range(from: string, to: string): Promise<any[]>;
  tickIfStale(): Promise<unknown>;
}

const js = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);
// thời điểm trong JSON đổi về dạng ISO như các cột thường
const iso = (rows: Row[], ...keys: string[]) => rows.map(r => { for (const k of keys) if (r[k]) r[k] = new Date(r[k]).toISOString(); return r; });

export function createWorkspaceModule(deps: WorkspaceDeps) {
  async function bootstrap(user: CurrentUser, waitUntil: (p: Promise<unknown>) => void) {
    waitUntil(deps.tickIfStale().catch(e => console.error('[tick]', e)));
    const cat = await deps.catalog();
    const { params, thr } = cat;
    const today = localDate(VN_TZ);
    const { start, bootFrom } = windows(params, today);
    const [rates, ticks, plans, [meta]] = await Promise.all([
      deps.range(bootFrom, '9999-12-31'),
      deps.db.query(`select t.market_id, t.d::text as d, min(t.mid) as l, max(t.mid) as h,
         (array_agg(t.mid order by t.at))[1] as o, (array_agg(t.mid order by t.at desc))[1] as c, count(*)::int as n
       from rate_tick t join market m on m.id = t.market_id where m.intra and t.kind = 'listed' and t.d >= $1 group by t.market_id, t.d`, [addDaysYmd(today, -400)]),
      deps.db.query(`select id, market_id, year, v, eff::text as eff, vals, note, by_name, draft, created_at from plan_version where year >= $1 order by market_id, year, v`, [Number(today.slice(0, 4)) - 1]),
      deps.db.query(`select
      (select coalesce(json_agg(x order by x.v), '[]') from (select v, at::text as at, by_name, how, vals from forecast_version) x) as fcv,
      (select coalesce(json_agg(x order by x.created_at desc), '[]') from (select id, market_id, kind, d::text as d, level, title, detail, action, open, created_at, closed_at, closed_note from alert
         where open or created_at > now() - interval '30 days' order by created_at desc limit 300) x) as alerts,
      (select coalesce(json_agg(x order by x.at desc), '[]') from (select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200) x) as edits,
      (select coalesce(json_agg(x order by x.at desc), '[]') from (select id, at, user_name, ms, scope, horizon from forecast_run order by at desc limit 20) x) as runs,
      (select coalesce(json_object_agg(market_id, d), '{}') from (select market_id, min(d)::text as d from rate where flag = 'auto' group by market_id) x) as first_auto,
      (select max(at) from import_batch) as last_import,
      (select min(d)::text from rate) as first_rate`),
    ]);
    const O: Record<string, Record<string, number[]>> = {};
    for (const t of ticks) if (t.n > 1) (O[t.market_id] ||= {})[t.d] = [t.o, t.h, t.l, t.c];
    return {
      me: { id: user.id, name: user.name, email: user.email, unit: user.unit, role: user.role },
      env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
      serverNow: new Date().toISOString(), today, start,
      // khoảng đã gửi; hasOlder: còn số cũ hơn bootFrom trong khoảng lịch sử, trình duyệt tải sau qua rates/history
      loaded: { from: bootFrom, hasOlder: !!meta.first_rate && meta.first_rate < bootFrom && bootFrom > start },
      params, thr, markets: cat.markets, sources: cat.sources.map(({ reader, ...s }) => s), holidays: cat.holidays, rates: groupRates(rates), ohlc: O, plans,
      fcVersions: js(meta.fcv), alerts: iso(js(meta.alerts), 'created_at', 'closed_at'), edits: iso(js(meta.edits), 'at'), runs: iso(js(meta.runs), 'at'),
      firstAuto: js(meta.first_auto), lastImport: meta.last_import || null,
    };
  }
  return { routes: [route('GET', 'bootstrap', 'view', ({ user, waitUntil }) => bootstrap(user, waitUntil))] };
}
