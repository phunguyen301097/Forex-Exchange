// Composition root: nơi DUY NHẤT tạo các module và nối chúng với nhau (DI thủ công, không dùng thư viện).
// Module chỉ biết cổng (interface) của module khác; ở đây quyết định cài đặt nào đứng sau cổng nào.
// Hai chỗ phụ thuộc vòng (tham số ↔ người dùng, tỷ giá ↔ lịch chạy) được nối bằng hàm đóng gói (closure) gọi trễ.
import { Connection } from '../kernel/db/database.js';
import { JobLock } from '../kernel/db/job-lock.js';
import { Migrator } from '../kernel/db/migrator.js';
import { EventBus } from '../kernel/events/event-bus.js';
import type { Route } from '../kernel/http/router.js';
import { createAuditModule } from '../modules/audit/index.js';
import { createSettingsModule } from '../modules/settings/index.js';
import { createIdentityModule } from '../modules/identity/index.js';
import { createCatalogModule } from '../modules/catalog/index.js';
import { createPlansModule } from '../modules/plans/index.js';
import { createRatesModule, type RateEvent } from '../modules/rates/index.js';
import { createAlertsModule } from '../modules/alerts/index.js';
import { createManualEntryModule } from '../modules/manual-entry/index.js';
import { createForecastModule } from '../modules/forecast/index.js';
import { createNewsModule } from '../modules/news/index.js';
import { createSourcesModule } from '../modules/sources/index.js';
import { createSchedulerModule } from '../modules/scheduler/index.js';
import { createMonitoringModule } from '../modules/monitoring/index.js';
import { createWorkspaceModule } from '../modules/workspace/index.js';
import { createPublicViewModule } from '../modules/public-view/index.js';
import { groupRates, windows } from '../modules/rates/index.js';

import type { AuditEvent } from '../modules/audit/index.js';
import type { SettingsEvent } from '../modules/settings/index.js';
import type { IdentityEvent } from '../modules/identity/index.js';
import type { CatalogEvent } from '../modules/catalog/index.js';
import type { PlanEvent } from '../modules/plans/index.js';
import type { AlertEvent } from '../modules/alerts/index.js';
import type { ManualEntryEvent } from '../modules/manual-entry/index.js';
import type { ForecastEvent } from '../modules/forecast/index.js';
import type { SourceEvent } from '../modules/sources/index.js';
import type { SchedulerEvent } from '../modules/scheduler/index.js';

/** Mọi sự kiện miền của ứng dụng: mỗi module khai báo sự kiện của mình ở domain/events.ts. */
export type AppEvent = AuditEvent | SettingsEvent | IdentityEvent | CatalogEvent | PlanEvent | RateEvent | AlertEvent | ManualEntryEvent | ForecastEvent | SourceEvent | SchedulerEvent;

export function createContainer() {
  const db = new Connection();
  const events = new EventBus<AppEvent>();
  const lock = new JobLock(db);
  const migrator = new Migrator(db);

  // Nhật ký đăng ký nghe trước: mọi sự kiện kèm audit đều được ghi (sau các bộ nghe riêng của sự kiện đó).
  const audit = createAuditModule({ db, events });
  let identity: ReturnType<typeof createIdentityModule>;
  const settings = createSettingsModule({ db, events, users: { activeIds: () => identity.activeIds() } });
  const getSettings = () => settings.get();
  identity = createIdentityModule({ db, events, policy: { authParams: async () => (await getSettings()).params.auth } });
  const catalog = createCatalogModule({ db, events });
  const plans = createPlansModule({ db, events, market: catalog.market });

  let scheduler: ReturnType<typeof createSchedulerModule>;
  const rates = createRatesModule({
    db, events, plans,
    catalog: catalog.snapshot, settings: getSettings, markets: catalog.markets, holidays: catalog.holidays,
    tickIfStale: () => scheduler.tickIfStale(),
  });
  // Bộ nghe chạy trong giao dịch của bên phát: đọc ngưỡng qua cùng Executor
  const alerts = createAlertsModule({ db, events, thresholds: async ex => (await settings.get(ex)).thr });
  const sources = createSourcesModule({
    db, events, settings: getSettings, holidays: catalog.holidays,
    hasRate: (m, kind, d) => rates.queries.exists(m, kind, d),
    currentFlag: (m, kind, d) => rates.queries.botStateOf(m, kind, d),
    record: (src, r) => rates.commands.recordBotReading(src, r),
    hold: (src, d) => rates.commands.holdPrevious({ market_id: src.market_id, kind: src.kind, d }, src.market_name, 'quá hạn nhập bù', null),
  });
  const manualEntry = createManualEntryModule({
    db, events, market: catalog.market, markets: catalog.markets, holidays: catalog.holidays, settings: getSettings,
    rates: {
      writeManual: (t, key, quote, userId) => rates.commands.writeManual(t, key, quote, userId),
      previous: (m, kind, d) => rates.queries.previous(m, kind, d),
      autoListedSince: from => rates.queries.autoListedSince(from),
    },
    botListedSince: from => sources.botListedSince(from),
  });
  const forecast = createForecastModule({
    db, events, markets: catalog.markets, marketIds: catalog.marketIds, settings: getSettings,
    series: id => rates.queries.series(id),
  });
  const news = createNewsModule({ db, settings: getSettings, runs: sources.runs });
  scheduler = createSchedulerModule({
    db, events, lock, settings: getSettings,
    runRates: o => sources.bot.run(o),
    runNews: o => news.run(o),
    autoLockForecast: () => forecast.autoLock(),
    minutesSinceRun: kind => sources.minutesSinceRun(kind),
    sourceExists: id => sources.exists(id),
    purge: async params => { await sources.purgeResults(params.bot.keepResultDays); await rates.purgeTicks(); await rates.purgeTrash(params.trashDays); await publicView.purge(params.publicView.keepDays); },
  });
  const monitoring = createMonitoringModule({ db, sources: sources.monitoring, flagsSince: from => rates.queries.flagsSince(from) });
  const workspace = createWorkspaceModule({ db, catalog: catalog.snapshot, range: (a, b) => rates.queries.range(a, b), tickIfStale: () => scheduler.tickIfStale() });
  // Xem không cần đăng nhập: chỉ đọc qua cổng của tỷ giá và không gian làm việc; không chạy bù bot.
  const publicView = createPublicViewModule({
    db, settings: getSettings, catalog: catalog.snapshot, windows,
    today: () => rates.queries.today(() => {}, false),
    history: () => rates.queries.history(),
    ratesFrom: async from => groupRates(await rates.queries.range(from, '9999-12-31')),
    dayCandles: from => workspace.dayCandles(from),
    news: hours => news.list(hours),
    firstRate: () => workspace.firstRate(),
  });

  // Thứ tự giữ như bản trước: đăng nhập, lịch chạy, nghiệp vụ, quản trị
  const routes: Route[] = [
    ...identity.routes.filter(r => r.path.startsWith('auth/')),
    ...scheduler.routes.filter(r => !r.path.startsWith('admin/')),
    ...workspace.routes, ...rates.routes.filter(r => !r.path.startsWith('admin/')), ...manualEntry.routes, ...alerts.routes,
    ...plans.routes, ...forecast.routes, ...news.routes.filter(r => !r.path.startsWith('admin/')), ...audit.routes.filter(r => !r.path.startsWith('admin/')),
    ...identity.routes.filter(r => r.path.startsWith('admin/')), ...settings.routes, ...catalog.routes, ...sources.routes,
    ...scheduler.routes.filter(r => r.path.startsWith('admin/')), ...news.routes.filter(r => r.path.startsWith('admin/')),
    ...rates.routes.filter(r => r.path.startsWith('admin/')), ...audit.routes.filter(r => r.path.startsWith('admin/')), ...monitoring.routes,
    ...publicView.routes,
  ];

  /** Dữ liệu khởi tạo: danh mục, tham số mặc định (một giao dịch có khoá), rồi tài khoản quản trị đầu tiên. */
  async function seed() {
    await db.tx(async t => {
      await t.query('select pg_advisory_xact_lock(7270012)');
      await catalog.seed(t);
      await settings.seed(t);
    });
    await identity.ensureAdmin();
  }

  return { db, events, migrator, seed, routes, authenticate: identity.authenticate, scheduler, sources, news, rates, forecast };
}

export type Container = ReturnType<typeof createContainer>;

let instance: Container | null = null;
/** Một container cho mỗi tiến trình (một phiên bản hàm Vercel). */
export const container = () => (instance ??= createContainer());
