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

export function createContainer() {
  const db = new Connection();
  const events = new EventBus<RateEvent>();
  const lock = new JobLock(db);
  const migrator = new Migrator(db);

  const audit = createAuditModule(db);
  let identity: ReturnType<typeof createIdentityModule>;
  const settings = createSettingsModule({ db, audit: audit.trail, users: { activeIds: () => identity.activeUsers.activeIds() } });
  const getSettings = () => settings.service.get();
  identity = createIdentityModule({ db, audit: audit.trail, policy: { authParams: async () => (await getSettings()).params.auth } });
  const catalog = createCatalogModule({ db, audit: audit.trail });
  const plans = createPlansModule({ db, audit: audit.trail, market: catalog.market });

  let scheduler: ReturnType<typeof createSchedulerModule>;
  const rates = createRatesModule({
    db, audit: audit.trail, events, plans,
    catalog: catalog.snapshot, settings: getSettings, markets: catalog.markets, holidays: catalog.holidays,
    tickIfStale: () => scheduler.tickIfStale(),
  });
  const alerts = createAlertsModule({ db, audit: audit.trail, events, thresholds: async () => (await getSettings()).thr });
  const manualEntry = createManualEntryModule({
    db, audit: audit.trail, events, rates,
    market: catalog.market, markets: catalog.markets, holidays: catalog.holidays, settings: getSettings,
  });
  const forecast = createForecastModule({
    db, audit: audit.trail, markets: catalog.markets, marketIds: catalog.marketIds, settings: getSettings,
    series: id => rates.queries.series(id),
  });
  const sources = createSourcesModule({
    db, audit: audit.trail, settings: getSettings, holidays: catalog.holidays,
    hasRate: (m, kind, d) => rates.queries.exists(m, kind, d),
    currentFlag: (m, kind, d) => rates.queries.flagOf(m, kind, d),
    record: (src, r) => rates.commands.recordBotReading(src, r),
    openAlert: a => alerts.open(a),
  });
  const news = createNewsModule({ db, audit: audit.trail, settings: getSettings, runs: sources.runs });
  scheduler = createSchedulerModule({
    db, audit: audit.trail, lock, settings: getSettings,
    runRates: o => sources.bot.run(o),
    runNews: o => news.run(o),
    autoLockForecast: () => forecast.autoLock(),
    minutesSinceRun: kind => sources.minutesSinceRun(kind),
    sourceExists: id => sources.exists(id),
    purge: async params => { await sources.purgeResults(params.bot.keepResultDays); await rates.purgeTicks(); },
  });
  const monitoring = createMonitoringModule({ db, sources: sources.monitoring, flagsSince: from => rates.queries.flagsSince(from) });
  const workspace = createWorkspaceModule({ db, catalog: catalog.snapshot, range: (a, b) => rates.queries.range(a, b), tickIfStale: () => scheduler.tickIfStale() });

  // Thứ tự giữ như bản trước: đăng nhập, lịch chạy, nghiệp vụ, quản trị
  const routes: Route[] = [
    ...identity.routes.filter(r => r.path.startsWith('auth/')),
    ...scheduler.routes.filter(r => !r.path.startsWith('admin/')),
    ...workspace.routes, ...rates.routes.filter(r => !r.path.startsWith('admin/')), ...manualEntry.routes, ...alerts.routes,
    ...plans.routes, ...forecast.routes, ...news.routes.filter(r => !r.path.startsWith('admin/')), ...audit.routes.filter(r => !r.path.startsWith('admin/')),
    ...identity.routes.filter(r => r.path.startsWith('admin/')), ...settings.routes, ...catalog.routes, ...sources.routes,
    ...scheduler.routes.filter(r => r.path.startsWith('admin/')), ...news.routes.filter(r => r.path.startsWith('admin/')),
    ...rates.routes.filter(r => r.path.startsWith('admin/')), ...audit.routes.filter(r => r.path.startsWith('admin/')), ...monitoring.routes,
  ];

  /** Dữ liệu khởi tạo: danh mục, tham số mặc định (một giao dịch có khoá), rồi tài khoản quản trị đầu tiên. */
  async function seed() {
    await db.tx(async t => {
      await t.query('select pg_advisory_xact_lock(7270012)');
      await catalog.seed(t);
      await settings.repo.seedDefaults(t);
    });
    await identity.ensureAdmin();
  }

  return { db, migrator, seed, routes, authenticate: identity.authenticate, scheduler, sources, news, rates, forecast };
}

export type Container = ReturnType<typeof createContainer>;

let instance: Container | null = null;
/** Một container cho mỗi tiến trình (một phiên bản hàm Vercel). */
export const container = () => (instance ??= createContainer());
