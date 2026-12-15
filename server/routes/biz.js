// API khu nghiệp vụ: dữ liệu ban đầu, bảng điện, nhập tay, cảnh báo, kế hoạch, dự báo, đối chiếu, tin tức.
import { q, one, tx } from '../db.js';
import { audit } from '../auth.js';
import { getSettings, getHolidays } from '../settings.js';
import { tickIfStale } from '../jobs.js';
import { HttpError, bad } from '../http.js';
import { localDate, localHM, hmToMin, isWorkday, lastWorkday, addDaysYmd, VN_TZ } from '../time.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const posNum = (v, name) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw bad(`${name} phải là số dương`); return n; };
const KIND_LBL = { listed: 'tỷ giá niêm yết', free: 'giá tự do' };

// Giờ địa phương (ymd, HH:MM) của múi giờ tz đổi sang thời điểm UTC
export function zonedInstant(ymd, hm, tz) {
  const [y, mo, d] = ymd.split('-').map(Number), [h, mi] = hm.split(':').map(Number);
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let k = 0; k < 2; k++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    t += Date.UTC(y, mo - 1, d, h, mi) - asUtc;
  }
  return new Date(t);
}

const marketsQ = () => q(`select id, ord, name, cur, dec, tz, i, pi, intra, intra_note, has_free, rule from market order by ord`);

async function bootstrap({ user, waitUntil }) {
  waitUntil(tickIfStale().catch(e => console.error('[tick]', e)));
  const { params, thr } = await getSettings();
  const today = localDate(VN_TZ);
  const start = `${Number(today.slice(0, 4)) - params.historyYears + 1}-01-01`;
  const [markets, sources, holidays, rates, ticks, plans, fcv, alerts, edits, runs, firstAuto, imports] = await Promise.all([
    marketsQ(),
    q(`select id, market_id, kind, name, url, lvl, rule, run_at, lag, retry, gap, fallback, enabled, reader = 'manual' as manual from source order by market_id, kind`),
    getHolidays(),
    q(`select market_id, kind, d::text as d, buy, sell, mid, flag, source from rate where d >= $1 order by d`, [start]),
    q(`select t.market_id, t.d::text as d, min(t.mid) as l, max(t.mid) as h,
         (array_agg(t.mid order by t.at))[1] as o, (array_agg(t.mid order by t.at desc))[1] as c, count(*)::int as n
       from rate_tick t join market m on m.id = t.market_id where m.intra and t.kind = 'listed' and t.d >= $1 group by t.market_id, t.d`, [addDaysYmd(today, -400)]),
    q(`select id, market_id, year, v, eff::text as eff, vals, note, by_name, draft, created_at from plan_version where year >= $1 order by market_id, year, v`, [Number(today.slice(0, 4)) - 1]),
    q(`select v, at::text as at, by_name, how, vals from forecast_version order by v`),
    q(`select id, market_id, kind, d::text as d, level, title, detail, action, open, created_at, closed_at, closed_note from alert where open or created_at > now() - interval '30 days' order by created_at desc limit 300`),
    q(`select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200`),
    q(`select id, at, user_name, ms, scope, horizon from forecast_run order by at desc limit 20`),
    q(`select market_id, min(d)::text as d from rate where flag = 'auto' group by market_id`),
    q(`select max(at) as at from import_batch`),
  ]);
  const R = {};
  for (const r of rates) ((R[r.market_id] ||= { listed: [], free: [] })[r.kind]).push([r.d, r.buy, r.sell, r.mid, r.flag, r.source]);
  const O = {};
  for (const t of ticks) if (t.n > 1) (O[t.market_id] ||= {})[t.d] = [t.o, t.h, t.l, t.c];
  return {
    me: { id: user.id, name: user.name, email: user.email, unit: user.unit, role: user.role },
    env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
    serverNow: new Date().toISOString(), today, start,
    params, thr, markets, sources, holidays, rates: R, ohlc: O, plans, fcVersions: fcv, alerts, edits, runs,
    firstAuto: Object.fromEntries(firstAuto.map(r => [r.market_id, r.d])), lastImport: imports[0]?.at || null,
  };
}

// Bảng điện: số hôm nay, tham chiếu (số ngày có số liền trước), các lần số đổi trong ngày, giờ chốt phiên theo giờ nước sở tại.
async function today({ waitUntil }) {
  waitUntil(tickIfStale().catch(e => console.error('[tick]', e)));
  const { params } = await getSettings();
  const holidays = await getHolidays();
  const markets = await marketsQ();
  const srcs = await q(`select id, market_id, kind, name, run_at, reader, enabled from source`);
  const now = new Date();
  const out = [];
  for (const m of markets) {
    const dl = localDate(m.tz, now), work = isWorkday(holidays, m.id, dl), d = lastWorkday(holidays, m.id, dl);
    const row = { id: m.id, localDate: dl, day: d, workday: work, sessions: params.sessions.map(s => ({ time: s, at: zonedInstant(d, s, m.tz).toISOString() })) };
    for (const kind of m.has_free ? ['listed', 'free'] : ['listed']) {
      const s = srcs.find(x => x.market_id === m.id && x.kind === kind);
      const cur = await one(`select d::text as d, buy, sell, mid, flag, source, src_time, updated_at from rate where market_id = $1 and kind = $2 and d = $3`, [m.id, kind, d]);
      const ref = await one(`select d::text as d, buy, sell, mid, source from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [m.id, kind, d]);
      const ticks = await q(`select at, buy, sell, mid from rate_tick where market_id = $1 and kind = $2 and d = $3 order by at`, [m.id, kind, d]);
      const missing = await one(`select 1 as x from alert where market_id = $1 and kind = $2 and d = $3 and open`, [m.id, kind === 'free' ? 'free_missing' : 'missing', d]);
      const st = !work && cur ? 'noquote' : cur ? (cur.flag === 'manual' ? 'manual' : 'ok') : missing ? 'missing' : !work ? 'noquote'
        : hmToMin(localHM(m.tz, now)) < hmToMin(s?.run_at || '00:00') ? 'pending' : s?.reader === 'manual' ? 'wait_manual' : 'pending';
      row[kind] = { status: st, cur, ref, ticks, source: s?.name || null, runAt: s?.run_at || null };
    }
    out.push(row);
  }
  const last = await one(`select max(started_at) as at from bot_run where kind = 'rates' and finished_at is not null`);
  return { now: now.toISOString(), lastRun: last?.at || null, refreshMinutes: params.liveRefreshMinutes, markets: out };
}

// Nhập tay hoặc sửa số (TN13, ĐX1). Chỉ Chuyên viên P.ĐTTC. Lưu số cũ, số mới, lý do; đóng cảnh báo liên quan.
async function manual({ user, body, ip }) {
  const m = await one('select id, name, tz, dec, has_free from market where id = $1', [body.market]);
  if (!m) throw bad('Không có thị trường này');
  const kind = body.kind === 'free' ? 'free' : 'listed';
  if (kind === 'free' && !m.has_free) throw bad(`${m.name} không theo dõi giá tự do`);
  const d = body.d || localDate(m.tz);
  if (!YMD.test(d)) throw bad('Ngày không hợp lệ');
  if (d > localDate(m.tz)) throw bad('Không nhập số cho ngày trong tương lai');
  const reason = String(body.reason || '').trim();
  if (reason.length < 3) throw bad('Cần ghi nguồn lấy số và lý do');
  let buy, sell;
  if (kind === 'free' && body.value != null) { buy = sell = posNum(body.value, 'Giá tự do'); }
  else { buy = posNum(body.buy, 'Giá mua'); sell = posNum(body.sell, 'Giá bán'); if (sell < buy) throw bad('Giá bán không được thấp hơn giá mua'); }
  const mid = (buy + sell) / 2;
  const prev = await one(`select mid from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [m.id, kind, d]);
  if (prev && Math.abs(mid / prev.mid - 1) > 0.2 && !body.confirm)
    throw new HttpError(409, `Số mới lệch ${(Math.abs(mid / prev.mid - 1) * 100).toFixed(1).replace('.', ',')}% so với ngày có số liền trước. Kiểm tra lại, nếu đúng thì xác nhận để lưu.`, { confirm: true });
  await tx(async t => {
    const old = (await t.query(`select buy, sell, mid from rate where market_id = $1 and kind = $2 and d = $3`, [m.id, kind, d]))[0];
    await t.query(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, updated_by, updated_at) values ($1,$2,$3,$4,$5,$6,'manual','Nhập tay',$7, now())
      on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, flag = 'manual', source = 'Nhập tay', updated_by = excluded.updated_by, updated_at = now()`,
    [m.id, kind, d, buy, sell, mid, user.id]);
    await t.query(`insert into rate_tick(market_id, kind, d, buy, sell, mid) values ($1,$2,$3,$4,$5,$6)`, [m.id, kind, d, buy, sell, mid]);
    await t.query(`insert into rate_edit(user_id, user_name, market_id, kind, d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [user.id, user.name, m.id, kind, d, old?.buy ?? null, old?.sell ?? null, old?.mid ?? null, buy, sell, mid, reason]);
    await t.query(`update alert set open = false, closed_at = now(), closed_by = $4, closed_note = 'Đã nhập tay' where market_id = $1 and d = $2 and kind = any($3) and open`,
      [m.id, d, kind === 'free' ? ['free_missing'] : ['missing'], user.id]);
    await audit(user, 'Sửa số liệu', `Nhập tay ${KIND_LBL[kind]} ${m.name} ngày ${d.split('-').reverse().join('/')}`, { old: old || null, new: { buy, sell, mid }, reason }, ip, t.query);
  });
  return { ok: true, d };
}

async function closeAlert({ user, params, body, ip }) {
  const a = await one(`update alert set open = false, closed_at = now(), closed_by = $2, closed_note = $3 where id = $1 and open returning market_id, title`, [Number(params.id), user.id, String(body.note || 'Đóng tay').slice(0, 300)]);
  if (!a) throw new HttpError(404, 'Cảnh báo không còn mở');
  await audit(user, 'Cảnh báo', `Đóng cảnh báo: ${a.title}`, null, ip);
  return { ok: true };
}

async function createPlan({ user, body, ip }) {
  const m = await one('select id, name from market where id = $1', [body.market]);
  if (!m) throw bad('Không có thị trường này');
  const year = Number(body.year);
  if (!Number.isInteger(year)) throw bad('Năm không hợp lệ');
  if (!YMD.test(body.eff || '') || Number(body.eff.slice(0, 4)) > year + 1) throw bad('Ngày hiệu lực không hợp lệ');
  if (!Array.isArray(body.vals) || body.vals.length !== 12) throw bad('Cần đủ 12 tháng');
  const vals = body.vals.map((v, k) => posNum(v, 'Tháng ' + (k + 1)));
  const note = String(body.note || '').trim();
  if (note.length < 3) throw bad('Cần ghi lý do để lưu vết');
  const draft = !!body.draft;
  const row = await tx(async t => {
    const v = ((await t.query(`select max(v) as v from plan_version where market_id = $1 and year = $2`, [m.id, year]))[0]?.v || 0) + 1;
    const r = (await t.query(`insert into plan_version(market_id, year, v, eff, vals, note, by_name, user_id, draft) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, v`,
      [m.id, year, v, body.eff, vals, note, user.name, user.id, draft]))[0];
    await audit(user, 'Kế hoạch', `${draft ? 'Lưu nháp' : 'Ban hành'} phiên bản v${v} tỷ giá kế hoạch ${m.name} năm ${year}`, { eff: body.eff, vals, note }, ip, t.query);
    return r;
  });
  return row;
}
async function publishPlan({ user, params, ip }) {
  const p = await one(`update plan_version set draft = false where id = $1 and draft returning v, market_id, year`, [Number(params.id)]);
  if (!p) throw new HttpError(404, 'Không có bản nháp này');
  const m = await one('select name from market where id = $1', [p.market_id]);
  await audit(user, 'Kế hoạch', `Ban hành phiên bản v${p.v} tỷ giá kế hoạch ${m.name} năm ${p.year}`, null, ip);
  return { ok: true };
}

// Chốt kế hoạch phần mềm dự báo: số dự báo do trình duyệt của chuyên viên tính, lưu thành phiên bản không đổi.
async function lockForecast({ user, body, ip }) {
  const vals = body.vals;
  if (!vals || typeof vals !== 'object') throw bad('Thiếu số dự báo');
  const ids = new Set((await q('select id from market')).map(r => r.id));
  const clean = {};
  for (const [mk, mv] of Object.entries(vals)) {
    if (!ids.has(mk) || typeof mv !== 'object') continue;
    clean[mk] = {};
    for (const [k, v] of Object.entries(mv)) if (/^\d{4}-\d{2}$/.test(k) && Number(v) > 0) clean[mk][k] = Number(v);
  }
  if (!Object.keys(clean).length) throw bad('Không có số dự báo hợp lệ');
  const v = ((await one(`select max(v) as v from forecast_version`))?.v || 0) + 1;
  await q(`insert into forecast_version(v, at, by_name, how, vals) values ($1, $2, $3, 'Chốt tay', $4::text::jsonb)`, [v, localDate(VN_TZ), user.name, JSON.stringify(clean)]);
  await audit(user, 'Kế hoạch', `Chốt kế hoạch phần mềm dự báo phiên bản v${v} cho ${Object.keys(clean).length} thị trường`, null, ip);
  return { v };
}
async function logForecastRun({ user, body, ip }) {
  await q(`insert into forecast_run(user_name, ms, scope, horizon) values ($1,$2,$3,$4)`, [user.name, Math.round(Number(body.ms) || 0), String(body.scope || '').slice(0, 100), String(body.horizon || '').slice(0, 200)]);
  await audit(user, 'Dự báo', `Chạy lại dự báo và kiểm định ngược: ${String(body.scope || '').slice(0, 100)}`, null, ip);
  return { ok: true };
}
async function logExport({ user, body, ip }) {
  await audit(user, 'Xuất file', String(body.what || 'Xuất file').slice(0, 300), null, ip);
  return { ok: true };
}

// Đối chiếu chạy song song (ĐX2): số bot đọc được so với số chuyên viên nhập tay song song.
async function parallel() {
  const { params, thr } = await getSettings();
  const from = params.parallelFrom;
  if (!from) return { from: null, days: [], cells: {}, match: thr.match };
  const to = localDate(VN_TZ);
  const holidays = await getHolidays();
  const markets = await marketsQ();
  const bot = await q(`select s.market_id, r.src_date::text as d, (array_agg((r.buy + r.sell) / 2 order by r.at desc))[1] as mid
    from bot_result r join source s on s.id = r.source_id where s.kind = 'listed' and r.status in ('ok', 'stale') and r.src_date >= $1 group by s.market_id, r.src_date`, [from]);
  const auto = await q(`select market_id, d::text as d, mid from rate where kind = 'listed' and flag = 'auto' and d >= $1`, [from]);
  const man = await q(`select market_id, d::text as d, buy, sell, mid from parallel_entry where kind = 'listed' and d >= $1`, [from]);
  const days = [];
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) if (![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) days.push(d);
  const key = (a, b) => a + '|' + b;
  const B = new Map([...auto.map(r => [key(r.market_id, r.d), r.mid]), ...bot.map(r => [key(r.market_id, r.d), r.mid])]);
  const H = new Map(man.map(r => [key(r.market_id, r.d), r]));
  const cells = {};
  for (const m of markets) cells[m.id] = days.map(d => {
    if (!isWorkday(holidays, m.id, d)) return { s: 'off' };
    const b = B.get(key(m.id, d)), h = H.get(key(m.id, d));
    if (b == null || !h) return { s: 'm', bot: b ?? null, man: h?.mid ?? null };
    const dev = Math.abs(b / h.mid - 1) * 100;
    return { s: dev <= thr.match ? 'k' : 'x', bot: b, man: h.mid, dev };
  });
  return { from, days, cells, match: thr.match };
}
async function parallelEntry({ user, body, ip }) {
  const m = await one('select id, name, tz from market where id = $1', [body.market]);
  if (!m) throw bad('Không có thị trường này');
  if (!YMD.test(body.d || '') || body.d > localDate(m.tz)) throw bad('Ngày không hợp lệ');
  const buy = posNum(body.buy, 'Giá mua'), sell = posNum(body.sell, 'Giá bán');
  await q(`insert into parallel_entry(market_id, kind, d, buy, sell, mid, user_id) values ($1,'listed',$2,$3,$4,$5,$6)
    on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, user_id = excluded.user_id, at = now()`, [m.id, body.d, buy, sell, (buy + sell) / 2, user.id]);
  await audit(user, 'Sửa số liệu', `Nhập số đối chiếu chạy song song ${m.name} ngày ${body.d.split('-').reverse().join('/')}`, { buy, sell }, ip);
  return { ok: true };
}

async function news({ query }) {
  const { params } = await getSettings();
  const hours = Math.min(24 * 30, Math.max(6, parseInt(query.hours, 10) || params.news.lookbackHours));
  const rows = await q(`select market_id as m, title, url, domain, lang, published_at as at, tags, source as src from news_item
    where coalesce(published_at, fetched_at) > now() - ($1 || ' hours')::interval order by coalesce(published_at, fetched_at) desc limit 400`, [String(hours)]);
  const last = await one(`select max(finished_at) as at from bot_run where kind = 'news'`);
  return { hours, items: rows, updatedAt: last?.at || null };
}

async function edits() {
  return q(`select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200`);
}

export default [
  ['GET', 'bootstrap', 'view', bootstrap],
  ['GET', 'rates/today', 'view', today],
  ['GET', 'rates/edits', 'view', edits],
  ['POST', 'rates/manual', 'editRates', manual],
  ['POST', 'alerts/:id/close', 'editRates', closeAlert],
  ['POST', 'plans', 'plan', createPlan],
  ['POST', 'plans/:id/publish', 'plan', publishPlan],
  ['POST', 'forecast/lock', 'forecast', lockForecast],
  ['POST', 'forecast/runs', 'forecast', logForecastRun],
  ['POST', 'log/export', 'export', logExport],
  ['GET', 'parallel', 'view', parallel],
  ['POST', 'parallel', 'editRates', parallelEntry],
  ['GET', 'news', 'view', news],
];
