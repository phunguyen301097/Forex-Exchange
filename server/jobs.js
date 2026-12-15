// Việc chạy định kỳ: gọi mỗi vài phút (GitHub Actions hoặc lịch của Vercel gọi /api/cron/tick),
// hoặc tự kích hoạt khi có người dùng mở ứng dụng mà lần chạy trước đã quá hạn.
import { q, one } from './db.js';
import { runRates } from './bots/ratesBot.js';
import { runNews } from './bots/newsBot.js';
import { getSettings } from './settings.js';
import { runForecast, US } from '../src/forecast.js';
import { localDate, VN_TZ, isWeekendYmd, addDaysYmd } from './time.js';

// Khoá chống chạy trùng giữa nhiều hàm serverless
export async function withLock(name, minutes, fn) {
  const got = await q(`insert into job_lock(name, until) values ($1, now() + ($2 || ' minutes')::interval)
    on conflict (name) do update set until = excluded.until where job_lock.until < now() returning name`, [name, String(minutes)]);
  if (!got.length) return { skipped: 'đang có lượt khác chạy' };
  try { return await fn(); } finally { await q(`update job_lock set until = now() where name = $1`, [name]); }
}

const minsSince = async kind => {
  const r = await one(`select extract(epoch from (now() - started_at)) / 60 as m from bot_run where kind = $1 order by started_at desc limit 1`, [kind]);
  return r ? r.m : Infinity;
};

export async function tick({ trigger = 'cron' } = {}) {
  return withLock('tick', 5, async () => {
    const { params } = await getSettings();
    const out = { rates: await runRates({ trigger }) };
    if ((await minsSince('news')) >= params.news.botMinutes - 0.5) out.news = await runNews({ trigger }).catch(e => ({ error: e.message }));
    out.forecast = await autoLockForecast().catch(e => ({ error: e.message }));
    await q(`delete from bot_result where at < now() - ($1 || ' days')::interval`, [String(params.bot.keepResultDays)]);
    await q(`delete from bot_run where started_at < now() - ($1 || ' days')::interval`, [String(params.bot.keepResultDays)]);
    await q(`delete from rate_tick where at < now() - interval '400 days'`);
    return out;
  });
}

// Khi người dùng mở ứng dụng: lần chạy gần nhất đã quá chu kỳ thì chạy bù (dự phòng khi lịch ngoài không gọi).
export async function tickIfStale() {
  const { params } = await getSettings();
  if ((await minsSince('rates')) < params.bot.tickMinutes * 1.5) return null;
  return tick({ trigger: 'lazy' });
}

// Chuỗi trung bình theo phiên (thứ Hai–thứ Sáu) của một thị trường, ngày nghỉ lấy số ngày gần nhất trước đó (QT06)
export async function dailySeries(marketId, kind = 'listed') {
  const rows = await q(`select d::text as d, mid from rate where market_id = $1 and kind = $2 order by d`, [marketId, kind]);
  if (!rows.length) return { dates: [], vals: [] };
  const by = new Map(rows.map(r => [r.d, r.mid]));
  const dates = [], vals = []; let last = null;
  for (let d = rows[0].d, end = localDate(VN_TZ); d <= end; d = addDaysYmd(d, 1)) {
    if (by.has(d)) last = by.get(d);
    if (isWeekendYmd(d) || last == null) continue;
    const [y, m, dd] = d.split('-').map(Number);
    dates.push(new Date(y, m - 1, dd).getTime()); vals.push(last);
  }
  return { dates, vals };
}

// Đầu mỗi tháng tự chốt một phiên bản kế hoạch dự báo (số dự báo cuối các tháng còn lại trong năm).
export async function autoLockForecast(now = new Date()) {
  const today = localDate(VN_TZ, now), first = today.slice(0, 8) + '01';
  if (await one(`select 1 as x from forecast_version where at >= $1 limit 1`, [first])) return { skipped: 'đã có phiên bản tháng này' };
  const { params } = await getSettings();
  const markets = await q(`select id, name, cur, dec, i, pi from market order by ord`);
  US.i = params.forecast.usI ?? US.i; US.pi = params.forecast.usPi ?? US.pi;
  const vals = {};
  for (const m of markets) {
    const s = await dailySeries(m.id);
    if (s.vals.length < params.forecast.minPoints) continue;
    const f = runForecast({ id: m.id, name: m.name, cur: m.cur, dec: m.dec, i: m.i, pi: m.pi, dates: s.dates, vals: s.vals, years: params.forecast.yearsAhead });
    vals[m.id] = {};
    for (const z of f.hz.filter(z => z.kinds.includes('month'))) { const d = new Date(z.t); vals[m.id][`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] = z.ens; }
  }
  if (!Object.keys(vals).length) return { skipped: 'chưa đủ dữ liệu lịch sử để dự báo' };
  const v = ((await one(`select max(v) as v from forecast_version`))?.v || 0) + 1;
  await q(`insert into forecast_version(v, at, by_name, how, vals) values ($1, $2, 'Hệ thống', 'Tự động đầu tháng', $3::text::jsonb)`, [v, today, JSON.stringify(vals)]);
  return { locked: v };
}
