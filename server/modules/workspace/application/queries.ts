// Query "dữ liệu ban đầu" (GET bootstrap) mà giao diện tải một lần khi mở.
// Chỉ gồm tỷ giá bootYears năm gần nhất; phần cũ hơn lấy qua rates/history khi trang cần.
import type { Row } from '../../../kernel/db/database.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { addDaysYmd, localDate, VN_TZ } from '../../../kernel/time.js';
import type { CatalogSnapshot } from '../../catalog/index.js';
import { groupRates, windows } from '../../rates/index.js';
import type { BootstrapReadModel } from '../infrastructure/bootstrap.read-model.js';

export interface WorkspaceDeps {
  catalog(): Promise<CatalogSnapshot>;
  range(from: string, to: string): Promise<any[]>;
  tickIfStale(): Promise<unknown>;
}

const js = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);
// thời điểm trong JSON đổi về dạng ISO như các cột thường
const iso = (rows: Row[], ...keys: string[]) => rows.map(r => { for (const k of keys) if (r[k]) r[k] = new Date(r[k]).toISOString(); return r; });

export class WorkspaceQueries {
  constructor(private readonly rm: BootstrapReadModel, private readonly deps: WorkspaceDeps) {}

  /** Nến trong ngày (thị trường -> ngày -> [mở, cao, thấp, đóng]), chỉ ngày có từ hai lần đổi số. */
  async candles(from: string): Promise<Record<string, Record<string, number[]>>> {
    const O: Record<string, Record<string, number[]>> = {};
    for (const t of await this.rm.dayCandles(from)) if (t.n > 1) (O[t.market_id] ||= {})[t.d] = [t.o, t.h, t.l, t.c];
    return O;
  }

  async bootstrap(user: CurrentUser, waitUntil: (p: Promise<unknown>) => void) {
    waitUntil(this.deps.tickIfStale().catch(e => console.error('[tick]', e)));
    const cat = await this.deps.catalog();
    const { params, thr } = cat;
    const today = localDate(VN_TZ);
    const { start, bootFrom } = windows(params, today);
    const [rates, O, plans, meta] = await Promise.all([
      this.deps.range(bootFrom, '9999-12-31'),
      this.candles(addDaysYmd(today, -400)),
      this.rm.plans(Number(today.slice(0, 4)) - 1),
      this.rm.meta(),
    ]);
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
}
