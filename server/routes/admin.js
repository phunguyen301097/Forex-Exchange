// API khu Quản trị (P.KTCN): nguồn và bot, lịch và ngày nghỉ, tham số, ngưỡng, người dùng, nhật ký, dữ liệu lịch sử.
import { q, one, tx, dbKind } from '../db.js';
import { audit, hashPassword, tempPassword, ROLES } from '../auth.js';
import { getSettings, getHolidays } from '../settings.js';
import { runRates } from '../bots/ratesBot.js';
import { runNews } from '../bots/newsBot.js';
import { NEWS_SOURCES } from '../bots/newsReaders.js';
import { withLock } from '../jobs.js';
import { HttpError, bad } from '../http.js';
import { localDate, VN_TZ, addDaysYmd, isWorkday } from '../time.js';
import { sampleHistory, insertRates } from '../sample.js';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const intIn = (v, a, b, name) => { const n = Number(v); if (!Number.isInteger(n) || n < a || n > b) throw bad(`${name} phải là số nguyên từ ${a} đến ${b}`); return n; };
const numIn = (v, a, b, name) => { const n = Number(v); if (!Number.isFinite(n) || n < a || n > b) throw bad(`${name} phải trong khoảng ${a} – ${b}`); return n; };

/* ---------- Bảng điều khiển ---------- */
async function overview() {
  const today = localDate(VN_TZ);
  const [srcs, latest, runs, lastNews, size, counts] = await Promise.all([
    q(`select s.*, m.name as market_name, m.tz from source s join market m on m.id = s.market_id order by m.ord, s.kind`),
    q(`select distinct on (source_id) source_id, at, status, reason, http, ms, buy, sell, src_date::text as src_date, src_time, note, url from bot_result order by source_id, at desc`),
    q(`select id, kind, trigger, started_at, finished_at, summary from bot_run order by started_at desc limit 30`),
    q(`select max(finished_at) as at from bot_run where kind = 'news'`),
    (async () => ((await dbKind()) === 'postgres' ? (await one(`select pg_database_size(current_database())::bigint as b`)).b : null))().catch(() => null),
    one(`select (select count(*) from rate)::int as rates, (select count(*) from app_user where active)::int as users, (select count(*) from alert where open)::int as open_alerts, (select count(*) from news_item)::int as news`),
  ]);
  const todayRates = await q(`select market_id, kind, flag from rate where d >= $1`, [addDaysYmd(today, -1)]);
  return {
    today, sources: srcs, latest, runs, lastNews: lastNews[0]?.at || null, dbBytes: size, counts, todayRates,
    health: {
      db: await dbKind(), cronSecret: !!process.env.CRON_SECRET, env: process.env.APP_ENV || process.env.VERCEL_ENV || 'local',
      commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null, branch: process.env.VERCEL_GIT_COMMIT_REF || null,
      lastTick: runs.find(r => r.kind === 'rates')?.started_at || null,
    },
  };
}

/* ---------- Nguồn và bot ---------- */
async function listSources() {
  return q(`select s.*, m.name as market_name, m.tz from source s join market m on m.id = s.market_id order by m.ord, s.kind`);
}
async function updateSource({ user, params, body, ip }) {
  const s = await one(`select * from source where id = $1`, [params.id]);
  if (!s) throw new HttpError(404, 'Không có nguồn này');
  const v = {
    name: String(body.name ?? s.name).trim().slice(0, 100) || s.name,
    lvl: ['API', 'Đọc trang web', 'Nhập tay'].includes(body.lvl) ? body.lvl : s.lvl,
    rule: body.rule == null ? s.rule : String(body.rule).slice(0, 500),
    run_at: body.run_at == null ? s.run_at : (HM.test(body.run_at) ? body.run_at : (() => { throw bad('Giờ chạy dạng HH:MM'); })()),
    lag: body.lag == null ? s.lag : intIn(body.lag, 0, 3, 'Lệch ngày'),
    retry: body.retry == null ? s.retry : intIn(body.retry, 0, 10, 'Số lần thử lại'),
    gap: body.gap == null ? s.gap : intIn(body.gap, 1, 120, 'Khoảng cách thử lại'),
    fallback: body.fallback == null ? s.fallback : String(body.fallback).slice(0, 100),
    enabled: body.enabled == null ? s.enabled : !!body.enabled,
  };
  await q(`update source set name=$2, lvl=$3, rule=$4, run_at=$5, lag=$6, retry=$7, gap=$8, fallback=$9, enabled=$10, updated_at=now() where id=$1`,
    [s.id, v.name, v.lvl, v.rule, v.run_at, v.lag, v.retry, v.gap, v.fallback, v.enabled]);
  const changed = Object.keys(v).filter(k => String(v[k]) !== String(s[k]));
  await audit(user, 'Cấu hình', changed.length === 1 && changed[0] === 'enabled' ? `${v.enabled ? 'Bật' : 'Tắt'} nguồn ${s.name} (${s.market_id})` : `Sửa cấu hình nguồn ${s.name} (${s.market_id}): ${changed.join(', ') || 'không đổi'}`,
    Object.fromEntries(changed.map(k => [k, { old: s[k], new: v[k] }])), ip);
  return { ok: true };
}
async function runBot({ user, body, ip }) {
  if (body.kind === 'news') {
    const r = await runNews({ trigger: 'manual', user });
    await audit(user, 'Cấu hình', 'Chạy ngay bot tin tức', r, ip);
    return r;
  }
  const ids = body.sourceId ? [String(body.sourceId)] : null;
  if (ids && !(await one('select 1 as x from source where id = $1', ids))) throw new HttpError(404, 'Không có nguồn này');
  const r = await withLock('manual-run', 2, () => runRates({ trigger: 'manual', user, sourceIds: ids, force: true }));
  if (r.skipped) throw new HttpError(409, 'Đang có một lượt chạy khác, thử lại sau ít giây');
  await audit(user, 'Cấu hình', ids ? `Chạy ngay nguồn ${ids[0]}` : 'Chạy ngay toàn bộ nguồn tỷ giá', { ok: r.ok, bad: r.bad }, ip);
  return r;
}
async function botResults({ query }) {
  const days = Math.min(30, Math.max(1, parseInt(query.days, 10) || 2));
  const src = query.source ? String(query.source) : null;
  return q(`select r.id, r.source_id, r.at, r.status, r.reason, r.http, r.ms, r.buy, r.sell, r.src_date::text as src_date, r.src_time, r.note, r.url, b.trigger
    from bot_result r left join bot_run b on b.id = r.run_id where r.at > now() - ($1 || ' days')::interval ${src ? 'and r.source_id = $2' : ''} order by r.at desc limit 500`, src ? [String(days), src] : [String(days)]);
}
async function newsSources() {
  const latest = await q(`select distinct on (source_id) source_id, at, status, reason, http, ms, note, url from bot_result where source_id like 'news:%' order by source_id, at desc`);
  const by = Object.fromEntries(latest.map(r => [r.source_id.slice(5), r]));
  const counts = await one(`select count(*)::int as n, max(fetched_at) as at from news_item`);
  return { sources: NEWS_SOURCES.map(s => ({ ...s, last: by[s.id] || null })), items: counts.n, lastItemAt: counts.at };
}

/* ---------- Lịch chạy và ngày nghỉ ---------- */
async function addHoliday({ user, body, ip }) {
  const ids = (await q('select id from market')).map(r => r.id);
  const markets = (Array.isArray(body.markets) ? body.markets : []).filter(x => ids.includes(x));
  if (!markets.length) throw bad('Chọn ít nhất một thị trường');
  const note = String(body.note || '').trim();
  if (!note) throw bad('Cần ghi chú ngày nghỉ');
  let md = null, d = null;
  if (body.repeat) { if (!/^\d{2}-\d{2}$/.test(body.md || '')) throw bad('Ngày lặp lại dạng MM-DD'); md = body.md; }
  else { if (!YMD.test(body.d || '')) throw bad('Ngày dạng YYYY-MM-DD'); d = body.d; }
  const r = await one(`insert into holiday(md, d, markets, note) values ($1, $2, $3, $4) returning id`, [md, d, markets, note]);
  await audit(user, 'Cấu hình', `Thêm ngày nghỉ ${md ? md.split('-').reverse().join('/') + ' hằng năm' : d.split('-').reverse().join('/')}: ${note}`, { markets }, ip);
  return r;
}
async function delHoliday({ user, params, ip }) {
  const h = await one(`delete from holiday where id = $1 returning md, d::text as d, note`, [Number(params.id)]);
  if (!h) throw new HttpError(404, 'Không có ngày nghỉ này');
  await audit(user, 'Cấu hình', `Xoá ngày nghỉ ${h.md ? h.md.split('-').reverse().join('/') + ' hằng năm' : h.d.split('-').reverse().join('/')}: ${h.note}`, null, ip);
  return { ok: true };
}

/* ---------- Tham số hệ thống và ngưỡng ---------- */
async function putParams({ user, body, ip }) {
  const { params: cur } = await getSettings();
  const b = body || {};
  const sessions = Array.isArray(b.sessions) ? [...new Set(b.sessions)].sort() : cur.sessions;
  if (!sessions.length || sessions.length > 4 || !sessions.every(t => HM.test(t))) throw bad('Cần 1–4 giờ chốt phiên, dạng HH:MM');
  if (b.parallelFrom != null && b.parallelFrom !== '' && !YMD.test(b.parallelFrom)) throw bad('Ngày bắt đầu chạy song song dạng YYYY-MM-DD');
  const f = b.forecast || {}, n = b.news || {}, bt = b.bot || {}, a = b.auth || {};
  const next = {
    ...cur,
    sessions,
    p2pSnapshot: b.p2pSnapshot == null ? cur.p2pSnapshot : HM.test(b.p2pSnapshot) ? b.p2pSnapshot : (() => { throw bad('Giờ chụp giá tự do dạng HH:MM'); })(),
    liveRefreshMinutes: b.liveRefreshMinutes == null ? cur.liveRefreshMinutes : intIn(b.liveRefreshMinutes, 1, 120, 'Chu kỳ đọc lại Bảng điện'),
    historyYears: b.historyYears == null ? cur.historyYears : intIn(b.historyYears, 1, 30, 'Số năm lịch sử'),
    bootYears: b.bootYears == null ? cur.bootYears : intIn(b.bootYears, 1, 30, 'Số năm tải ngay khi mở'),
    parallelFrom: b.parallelFrom === undefined ? cur.parallelFrom : (b.parallelFrom || null),
    forecast: {
      ...cur.forecast,
      yearsAhead: f.yearsAhead == null ? cur.forecast.yearsAhead : intIn(f.yearsAhead, 1, 10, 'Số năm dự báo'),
      chartYearsDefault: f.chartYearsDefault == null ? cur.forecast.chartYearsDefault : intIn(f.chartYearsDefault, 0, 10, 'Năm vẽ biểu đồ dự báo'),
      freeAfterMonths: f.freeAfterMonths == null ? cur.forecast.freeAfterMonths : intIn(f.freeAfterMonths, 1, 24, 'Số tháng giá tự do'),
      minPoints: f.minPoints == null ? cur.forecast.minPoints : intIn(f.minPoints, 20, 2000, 'Số phiên tối thiểu để dự báo'),
      usI: f.usI == null ? cur.forecast.usI : numIn(f.usI, -0.05, 0.5, 'Lãi suất USD'),
      usPi: f.usPi == null ? cur.forecast.usPi : numIn(f.usPi, -0.05, 0.5, 'Lạm phát USD'),
    },
    news: {
      ...cur.news,
      lookbackHours: n.lookbackHours == null ? cur.news.lookbackHours : intIn(n.lookbackHours, 6, 720, 'Số giờ lấy tin'),
      refreshMinutes: n.refreshMinutes == null ? cur.news.refreshMinutes : intIn(n.refreshMinutes, 5, 240, 'Chu kỳ đọc lại tin'),
      overviewItems: n.overviewItems == null ? cur.news.overviewItems : intIn(n.overviewItems, 1, 20, 'Số tin ở Tổng quan'),
      botMinutes: n.botMinutes == null ? cur.news.botMinutes : intIn(n.botMinutes, 10, 720, 'Chu kỳ bot tin tức'),
      keepDays: n.keepDays == null ? cur.news.keepDays : intIn(n.keepDays, 7, 3650, 'Số ngày giữ tin'),
    },
    bot: {
      ...cur.bot,
      tickMinutes: bt.tickMinutes == null ? cur.bot.tickMinutes : intIn(bt.tickMinutes, 5, 120, 'Chu kỳ bot'),
      lastSessionGraceMinutes: bt.lastSessionGraceMinutes == null ? cur.bot.lastSessionGraceMinutes : intIn(bt.lastSessionGraceMinutes, 0, 600, 'Thời gian đọc thêm sau phiên cuối'),
      keepResultDays: bt.keepResultDays == null ? cur.bot.keepResultDays : intIn(bt.keepResultDays, 7, 3650, 'Số ngày giữ nhật ký bot'),
    },
    auth: {
      ...cur.auth,
      sessionHours: a.sessionHours == null ? cur.auth.sessionHours : intIn(a.sessionHours, 1, 72, 'Thời hạn phiên đăng nhập'),
      maxFailed: a.maxFailed == null ? cur.auth.maxFailed : intIn(a.maxFailed, 3, 20, 'Số lần sai mật khẩu'),
      lockMinutes: a.lockMinutes == null ? cur.auth.lockMinutes : intIn(a.lockMinutes, 1, 1440, 'Thời gian khoá'),
      minPasswordLength: a.minPasswordLength == null ? cur.auth.minPasswordLength : intIn(a.minPasswordLength, 8, 64, 'Độ dài mật khẩu'),
    },
  };
  next.forecast.chartYearsDefault = Math.min(next.forecast.chartYearsDefault, next.forecast.yearsAhead);
  await q(`insert into setting(key, value, updated_by, updated_at) values ('params', $1::text::jsonb, $2, now()) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [JSON.stringify(next), user.id]);
  await audit(user, 'Cấu hình', 'Cập nhật tham số hệ thống', diff(cur, next), ip);
  return next;
}
async function putThr({ user, body, ip }) {
  const { thr: cur } = await getSettings();
  const b = body || {};
  const users = (await q(`select id from app_user where active`)).map(r => r.id);
  const pct = (k, name, max = 50) => (b[k] == null ? cur[k] : numIn(b[k], 0, max, name));
  const next = {
    planWarn: pct('planWarn', 'Mức cần theo dõi'), planBad: pct('planBad', 'Mức cần giải trình'), day: pct('day', 'Biến động một ngày'),
    mape: pct('mape', 'MAPE tối đa', 100), match: pct('match', 'Sai số coi là khớp', 10),
    remind: b.remind == null ? cur.remind : HM.test(b.remind) ? b.remind : (() => { throw bad('Giờ nhắc dạng HH:MM'); })(),
    ch: Array.isArray(b.ch) ? b.ch.filter(x => ['app', 'email', 'sms'].includes(x)) : cur.ch,
    to: Array.isArray(b.to) ? b.to.map(Number).filter(x => users.includes(x)) : cur.to,
  };
  if (next.planBad < next.planWarn) throw bad('Mức cần giải trình phải lớn hơn hoặc bằng mức cần theo dõi');
  await q(`insert into setting(key, value, updated_by, updated_at) values ('thr', $1::text::jsonb, $2, now()) on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [JSON.stringify(next), user.id]);
  await audit(user, 'Cấu hình', 'Cập nhật ngưỡng cảnh báo và kênh nhận', diff(cur, next), ip);
  return next;
}
function diff(a, b, pre = '') {
  const o = {};
  for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const x = a?.[k], y = b?.[k];
    if (x && y && typeof x === 'object' && !Array.isArray(x)) Object.assign(o, diff(x, y, pre + k + '.'));
    else if (JSON.stringify(x) !== JSON.stringify(y)) o[pre + k] = { old: x ?? null, new: y ?? null };
  }
  return o;
}

/* ---------- Người dùng và quyền ---------- */
async function listUsers() {
  return q(`select id, email, name, unit, role, active, must_change, last_login, created_at, (locked_until is not null and locked_until > now()) as locked from app_user order by active desc, role, name`);
}
async function createUser({ user, body, ip }) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Email không hợp lệ');
  const name = String(body.name || '').trim(), unit = String(body.unit || '').trim();
  if (!name) throw bad('Cần họ tên');
  if (!ROLES[body.role]) throw bad('Vai trò không hợp lệ');
  if (await one('select 1 as x from app_user where email = $1', [email])) throw new HttpError(409, 'Email này đã có tài khoản');
  const pw = tempPassword();
  const r = await one(`insert into app_user(email, name, unit, role, pw_hash, must_change) values ($1,$2,$3,$4,$5,true) returning id`, [email, name, unit, body.role, await hashPassword(pw)]);
  await audit(user, 'Người dùng', `Thêm người dùng ${name} (${ROLES[body.role]})`, { email }, ip);
  return { id: r.id, tempPassword: pw };
}
async function activeAdmins(exceptId) {
  return (await one(`select count(*)::int as n from app_user where role = 'admin' and active and id <> $1`, [exceptId])).n;
}
async function updateUser({ user, params, body, ip }) {
  const u = await one('select * from app_user where id = $1', [Number(params.id)]);
  if (!u) throw new HttpError(404, 'Không có người dùng này');
  const role = body.role == null ? u.role : ROLES[body.role] ? body.role : (() => { throw bad('Vai trò không hợp lệ'); })();
  const active = body.active == null ? u.active : !!body.active;
  if (u.role === 'admin' && (role !== 'admin' || !active) && (await activeAdmins(u.id)) === 0) throw bad('Cần giữ ít nhất một Quản trị đang hoạt động');
  const name = body.name == null ? u.name : String(body.name).trim() || u.name, unit = body.unit == null ? u.unit : String(body.unit).trim();
  await tx(async t => {
    await t.query(`update app_user set role=$2, active=$3, name=$4, unit=$5, locked_until = case when $6 then null else locked_until end where id=$1`, [u.id, role, active, name, unit, !!body.unlock]);
    if (!active || role !== u.role) await t.query(`delete from user_session where user_id = $1`, [u.id]);
    const acts = [];
    if (role !== u.role) acts.push(`Đổi vai trò ${u.name} thành ${ROLES[role]}`);
    if (active !== u.active) acts.push(`${active ? 'Mở' : 'Khoá'} tài khoản ${u.name}`);
    if (name !== u.name || unit !== u.unit) acts.push(`Sửa thông tin ${name}`);
    if (body.unlock) acts.push(`Mở khoá đăng nhập ${u.name}`);
    for (const a of acts) await audit(user, 'Người dùng', a, null, ip, t.query);
  });
  return { ok: true };
}
async function resetUser({ user, params, ip }) {
  const u = await one('select id, name from app_user where id = $1', [Number(params.id)]);
  if (!u) throw new HttpError(404, 'Không có người dùng này');
  const pw = tempPassword();
  await q(`update app_user set pw_hash = $2, must_change = true, failed_count = 0, locked_until = null where id = $1`, [u.id, await hashPassword(pw)]);
  await q(`delete from user_session where user_id = $1`, [u.id]);
  await audit(user, 'Người dùng', `Đặt lại mật khẩu ${u.name}`, null, ip);
  return { tempPassword: pw };
}

/* ---------- Nhật ký thao tác ---------- */
function auditWhere(query) {
  const w = [], p = [];
  if (query.type) { p.push(query.type); w.push(`type = $${p.length}`); }
  if (query.user) { p.push(query.user); w.push(`user_name = $${p.length}`); }
  if (query.q) { p.push('%' + String(query.q).toLowerCase() + '%'); w.push(`lower(action) like $${p.length}`); }
  if (YMD.test(query.from || '')) { p.push(query.from); w.push(`at >= $${p.length}::date`); }
  if (YMD.test(query.to || '')) { p.push(query.to); w.push(`at < $${p.length}::date + 1`); }
  return { where: w.length ? 'where ' + w.join(' and ') : '', p };
}
async function listAudit({ query }) {
  const { where, p } = auditWhere(query);
  const size = Math.min(200, Math.max(10, parseInt(query.size, 10) || 20)), page = Math.max(1, parseInt(query.page, 10) || 1);
  const total = (await one(`select count(*)::int as n from audit_log ${where}`, p)).n;
  const rows = await q(`select id, at, user_name, type, action, detail, ip from audit_log ${where} order by at desc, id desc limit ${size} offset ${(page - 1) * size}`, p);
  const users = (await q(`select distinct user_name from audit_log order by user_name`)).map(r => r.user_name);
  return { total, rows, users };
}
async function exportAudit({ query, user, ip }) {
  const { where, p } = auditWhere(query);
  const rows = await q(`select at, user_name, type, action, ip from audit_log ${where} order by at desc limit 20000`, p);
  await audit(user, 'Xuất file', `Xuất Excel nhật ký thao tác (${rows.length} dòng)`, query, ip);
  return { rows };
}

/* ---------- Dữ liệu lịch sử ---------- */
async function historySummary() {
  const today = localDate(VN_TZ);
  const markets = await q(`select id, name, has_free from market order by ord`);
  const holidays = await getHolidays();
  const cov = await q(`select market_id, kind, min(d)::text as d0, max(d)::text as d1, count(*)::int as n,
     count(*) filter (where flag = 'history')::int as hist, count(*) filter (where flag = 'auto')::int as auto, count(*) filter (where flag = 'manual')::int as manual
     from rate group by market_id, kind`);
  const days = await q(`select market_id, kind, d::text as d from rate where d >= $1`, [addDaysYmd(today, -366)]);
  const have = new Set(days.map(r => r.market_id + '|' + r.kind + '|' + r.d));
  const out = [];
  for (const m of markets) for (const kind of m.has_free ? ['listed', 'free'] : ['listed']) {
    const c = cov.find(x => x.market_id === m.id && x.kind === kind);
    let miss = 0;
    if (c) for (let d = c.d0 > addDaysYmd(today, -365) ? c.d0 : addDaysYmd(today, -365); d < today; d = addDaysYmd(d, 1)) if (isWorkday(holidays, m.id, d) && !have.has(m.id + '|' + kind + '|' + d)) miss++;
    out.push({ market_id: m.id, kind, d0: c?.d0 || null, d1: c?.d1 || null, n: c?.n || 0, hist: c?.hist || 0, auto: c?.auto || 0, manual: c?.manual || 0, miss365: c ? miss : null });
  }
  const imports = await q(`select id, at, user_name, file, rows, ok, note from import_batch order by at desc limit 50`);
  return { coverage: out, imports, sampleAllowed: sampleAllowed() };
}
// Nạp dữ liệu lịch sử từ file Excel/CSV (trình duyệt đọc file, gửi lên từng dòng đã tách cột).
// Mặc định không ghi đè số bot hoặc chuyên viên đã nhập; ghi đè số lịch sử cũ cùng ngày.
async function importHistory({ user, body, ip }) {
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length) throw bad('File không có dòng dữ liệu');
  if (rows.length > 60000) throw bad('Mỗi lần nạp tối đa 60.000 dòng');
  const markets = new Map((await q('select id, has_free, tz from market')).map(r => [r.id, r]));
  const errors = [], good = [];
  rows.forEach((r, k) => {
    const [mk, kind0, d, b, s, md] = r;
    const m = markets.get(String(mk || '').trim().toLowerCase()), kind = kind0 === 'free' || kind0 === 'tự do' ? 'free' : 'listed';
    const line = k + 2;
    if (!m) return errors.push({ line, error: 'Mã thị trường không đúng' });
    if (kind === 'free' && !m.has_free) return errors.push({ line, error: 'Thị trường này không theo dõi giá tự do' });
    if (!YMD.test(String(d || ''))) return errors.push({ line, error: 'Ngày không đúng dạng YYYY-MM-DD' });
    if (d > localDate(m.tz)) return errors.push({ line, error: 'Ngày trong tương lai' });
    const buy = b === '' || b == null ? null : Number(b), sell = s === '' || s == null ? null : Number(s);
    let mid = md === '' || md == null ? null : Number(md);
    if (mid == null && buy > 0 && sell > 0) mid = (buy + sell) / 2;
    if (!(mid > 0) || (buy != null && !(buy > 0)) || (sell != null && !(sell > 0))) return errors.push({ line, error: 'Số không hợp lệ' });
    good.push([m.id, kind, d, buy, sell, mid]);
  });
  if (errors.length && !body.skipErrors) return { status: 422, body: { error: `Có ${errors.length} dòng lỗi, chưa nạp dòng nào`, errors: errors.slice(0, 200), okRows: good.length } };
  const src = String(body.source || 'Nạp dữ liệu lịch sử').slice(0, 100);
  const n = await insertRates(good, 'history', src, user.id, { overwriteHistory: true });
  await q(`insert into import_batch(user_name, file, rows, ok, note) values ($1,$2,$3,$4,$5)`, [user.name, String(body.file || '').slice(0, 200), rows.length, n, errors.length ? `Bỏ qua ${errors.length} dòng lỗi` : null]);
  await audit(user, 'Dữ liệu', `Nạp dữ liệu lịch sử ${body.file || ''}: ${n}/${rows.length} dòng`, { errors: errors.length }, ip);
  return { ok: n, total: rows.length, skipped: rows.length - n - errors.length, errors: errors.slice(0, 200) };
}
const sampleAllowed = () => !['production'].includes(process.env.APP_ENV || '') && process.env.ALLOW_SAMPLE !== '0';
async function loadSample({ user, ip }) {
  if (!sampleAllowed()) throw new HttpError(403, 'Môi trường production không nạp dữ liệu mẫu');
  const r = await sampleHistory(user);
  await audit(user, 'Dữ liệu', `Nạp dữ liệu mẫu cho môi trường thử: ${r.rates} dòng tỷ giá, ${r.plans} phiên bản kế hoạch`, null, ip);
  return r;
}

export default [
  ['GET', 'admin/overview', 'audit', overview],
  ['GET', 'admin/sources', 'config', listSources],
  ['PUT', 'admin/sources/:id', 'config', updateSource],
  ['POST', 'admin/bot/run', 'config', runBot],
  ['GET', 'admin/bot/results', 'audit', botResults],
  ['GET', 'admin/bot/news', 'audit', newsSources],
  ['POST', 'admin/holidays', 'config', addHoliday],
  ['DELETE', 'admin/holidays/:id', 'config', delHoliday],
  ['PUT', 'admin/settings/params', 'config', putParams],
  ['PUT', 'admin/settings/thr', 'config', putThr],
  ['GET', 'admin/users', 'users', listUsers],
  ['POST', 'admin/users', 'users', createUser],
  ['PUT', 'admin/users/:id', 'users', updateUser],
  ['POST', 'admin/users/:id/reset', 'users', resetUser],
  ['GET', 'admin/audit', 'audit', listAudit],
  ['GET', 'admin/audit/export', 'audit', exportAudit],
  ['GET', 'admin/history', 'audit', historySummary],
  ['POST', 'admin/history/import', 'audit', importHistory],
  ['POST', 'admin/history/sample', 'audit', loadSample],
];
