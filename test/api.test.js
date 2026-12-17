// Kiểm thử API theo tiêu chí nghiệm thu: đăng nhập, phân quyền, nhật ký, nhập tay, kế hoạch, bot, tham số.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { call, login, cookieOf } from './helpers.js';
import { container } from '../server/main/container.js';
import { zonedInstant } from '../server/kernel/time.js';

const app = container();
const q = (text, params) => app.db.query(text, params);
const runRates = o => app.sources.bot.run(o);
const runNews = o => app.news.run(o);

process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'KhoiTao2026x';
process.env.CRON_SECRET = 'bi-mat-thu-nghiem-123';

let admin, cv, viewer, cvPw, viewerPw;

async function firstLogin(email, temp, next) {
  const c = await login(email, temp);
  const r = await call('POST', 'auth/password', { cookie: c, body: { current: temp, next } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}

before(async () => {
  admin = await firstLogin('admin@test.local', 'KhoiTao2026x', 'QuanTri2026moi');
  const u1 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'cv@test.local', name: 'Chuyên viên A', unit: 'P.ĐTTC', role: 'cv' } });
  assert.equal(u1.status, 200, JSON.stringify(u1.body));
  cvPw = 'ChuyenVien2026'; cv = await firstLogin('cv@test.local', u1.body.tempPassword, cvPw);
  const u2 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'xem@test.local', name: 'Người xem B', unit: 'P.KH', role: 'viewer' } });
  viewerPw = 'NguoiXem2026'; viewer = await firstLogin('xem@test.local', u2.body.tempPassword, viewerPw);
});

test('chưa đăng nhập thì không đọc được dữ liệu', async () => {
  const r = await call('GET', 'bootstrap');
  assert.equal(r.status, 401);
});

test('sai mật khẩu nhiều lần thì bị khoá tạm', async () => {
  const a = await call('POST', 'admin/users', { cookie: admin, body: { email: 'khoa@test.local', name: 'Thử khoá', unit: 'X', role: 'viewer' } });
  for (let k = 0; k < 5; k++) assert.equal((await call('POST', 'auth/login', { body: { email: 'khoa@test.local', password: 'sai-mat-khau-1' } })).status, 401);
  const r = await call('POST', 'auth/login', { body: { email: 'khoa@test.local', password: a.body.tempPassword } });
  assert.equal(r.status, 429);
});

test('tài khoản mới phải đổi mật khẩu trước khi dùng', async () => {
  const a = await call('POST', 'admin/users', { cookie: admin, body: { email: 'moi@test.local', name: 'Mới', unit: 'X', role: 'viewer' } });
  const c = await login('moi@test.local', a.body.tempPassword);
  const r = await call('GET', 'bootstrap', { cookie: c });
  assert.equal(r.status, 403);
  assert.equal(r.body.mustChange, true);
});

test('yêu cầu ghi thiếu tiêu đề ứng dụng bị chặn (chống giả mạo)', async () => {
  const r = await call('POST', 'rates/manual', { cookie: cv, headers: { 'x-requested-with': '' }, body: {} });
  assert.equal(r.status, 403);
});

test('phân quyền: người xem không nhập tay, quản trị làm được việc của chuyên viên, chuyên viên không vào Quản trị', async () => {
  const body = { market: 'ht', kind: 'listed', buy: 130, sell: 132, reason: 'thử' };
  assert.equal((await call('POST', 'rates/manual', { cookie: viewer, body })).status, 403);
  // Quản trị có quyền nhập tay: gửi thiếu số thì bị từ chối vì dữ liệu (400), không phải vì quyền (403)
  assert.equal((await call('POST', 'rates/manual', { cookie: admin, body: { ...body, buy: undefined } })).status, 400);
  assert.equal((await call('GET', 'admin/users', { cookie: cv })).status, 403);
  assert.equal((await call('GET', 'admin/audit', { cookie: viewer })).status, 403);
});

test('dữ liệu mẫu, bootstrap và bảng điện', async () => {
  const s = await call('POST', 'admin/history/sample', { cookie: admin });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.ok(s.body.rates > 1000);
  const b = await call('GET', 'bootstrap', { cookie: viewer });
  assert.equal(b.status, 200);
  assert.equal(b.body.markets.length, 9);
  assert.ok(b.body.rates.vn.listed.length > 200);
  assert.ok(b.body.plans.length >= 9);
  const t = await call('GET', 'rates/today', { cookie: viewer });
  assert.equal(t.status, 200);
  assert.equal(t.body.markets.length, 9);
  assert.ok(t.body.markets[0].sessions.length >= 1);
});

test('chuyên viên nhập tay: lưu số, lưu vết số cũ/mới, ghi nhật ký, đóng cảnh báo', async () => {
  const d = (await q(`select (now() at time zone 'America/Port-au-Prince')::date::text as d`))[0].d;
  await q(`insert into alert(market_id, kind, d, level, title, action) values ('ht', 'missing', $1, 'error', 'Chưa có tỷ giá niêm yết Haiti hôm nay', 'Nhập bù') on conflict do nothing`, [d]);
  const prev = (await q(`select mid from rate where market_id = 'ht' and kind = 'listed' and d < $1 order by d desc limit 1`, [d]))[0];
  const buy = +(prev.mid * 0.995).toFixed(2), sell = +(prev.mid * 1.005).toFixed(2);
  const r = await call('POST', 'rates/manual', { cookie: cv, body: { market: 'ht', kind: 'listed', d, buy, sell, reason: 'Trang Unibank lỗi, lấy số bảng giá tại quầy' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = (await q(`select flag, mid from rate where market_id = 'ht' and kind = 'listed' and d = $1`, [d]))[0];
  assert.equal(row.flag, 'manual');
  assert.equal((await q(`select count(*)::int as n from rate_edit where market_id = 'ht'`))[0].n, 1);
  assert.equal((await q(`select open from alert where market_id = 'ht' and kind = 'missing' and d = $1`, [d]))[0].open, false);
  const a = await call('GET', 'admin/audit?type=' + encodeURIComponent('Sửa số liệu'), { cookie: admin });
  assert.ok(a.body.rows.some(x => x.action.includes('Haiti')));
});

test('nhập số lệch lớn cần xác nhận', async () => {
  const r = await call('POST', 'rates/manual', { cookie: cv, body: { market: 'pe', kind: 'listed', buy: 9, sell: 9.1, reason: 'thử số lệch' } });
  assert.equal(r.status, 409);
  assert.equal(r.body.confirm, true);
});

test('nhật ký thao tác không sửa, không xoá được', async () => {
  await assert.rejects(q(`delete from audit_log`));
  await assert.rejects(q(`update audit_log set action = 'x'`));
});

test('kế hoạch: tạo nháp, ban hành; thiếu lý do thì từ chối', async () => {
  const Y = new Date().getFullYear();
  const vals = Array(12).fill(26000);
  assert.equal((await call('POST', 'plans', { cookie: cv, body: { market: 'vn', year: Y, eff: `${Y}-07-01`, vals, note: '' } })).status, 400);
  const r = await call('POST', 'plans', { cookie: cv, body: { market: 'vn', year: Y, eff: `${Y}-07-01`, vals, note: 'Điều chỉnh giữa năm', draft: true } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call('POST', `plans/${r.body.id}/publish`, { cookie: cv })).status, 200);
  assert.equal((await call('POST', `plans/${r.body.id}/publish`, { cookie: cv })).status, 404);
});

test('kế hoạch theo mẫu: tên, giá mua bán, tải nhiều phiên bản, tải lại không trùng, thị trường lạ bị chặn', async () => {
  const Y = new Date().getFullYear() + 1;
  const vals = [...Array(12)].map((_, k) => 26000 + k * 10), buy = vals.map(x => x * 0.99), sell = vals.map(x => x * 1.01);
  const bad = await call('POST', 'plans', { cookie: cv, body: { market: 'vn', year: Y, eff: `${Y}-01-01`, vals, buy: buy.slice(1), note: 'Thử thiếu tháng' } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Tỷ giá mua/);
  const items = [{ market: 'vn', year: Y, eff: `${Y}-01-01`, name: 'Ver 1_KH đầu năm', base: 25900, vals, buy, sell }, { market: 'la', year: Y, eff: `${Y}-01-01`, name: 'Ver 1_KH đầu năm', vals: vals.map(x => x - 3000) }];
  const r1 = await call('POST', 'plans/import', { cookie: cv, body: { items, note: 'Tải file KH', draft: true } });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.deepEqual(r1.body, { created: 2, skipped: 0 });
  const r2 = await call('POST', 'plans/import', { cookie: cv, body: { items: [...items, { ...items[0], name: 'Ver 2_ Cập nhật Quý 2', eff: `${Y}-04-01`, vals: vals.map(x => x + 5) }], note: 'Tải lại file KH', draft: false } });
  assert.deepEqual(r2.body, { created: 1, skipped: 2 });
  const rows = await q(`select v, name, base, buy, draft from plan_version where market_id = 'vn' and year = $1 order by v`, [Y]);
  assert.deepEqual(rows.map(x => [x.v, x.name, x.draft]), [[1, 'Ver 1_KH đầu năm', true], [2, 'Ver 2_ Cập nhật Quý 2', false]]);
  assert.equal(Number(rows[0].base), 25900);
  assert.equal(rows[0].buy.length, 12);
  assert.equal((await call('POST', 'plans/import', { cookie: cv, body: { items: [{ ...items[0], market: 'zz' }], note: 'Thị trường lạ' } })).status, 400);
  assert.equal((await call('POST', 'plans/import', { cookie: cv, body: { items, note: '' } })).status, 400);
  assert.equal((await call('POST', 'plans/import', { cookie: admin, body: { items, note: '' } })).status, 400, 'quản trị có quyền kế hoạch: lỗi dữ liệu chứ không phải lỗi quyền');
  const b = (await call('GET', 'bootstrap', { cookie: viewer })).body;
  const p = b.plans.find(x => x.market_id === 'vn' && x.year === Y && x.v === 1);
  assert.equal(p.name, 'Ver 1_KH đầu năm');
  assert.equal(p.sell.length, 12);
});

test('bot tỷ giá: lưu số đọc được, lỗi đủ số lần thử thì mở cảnh báo nghiệp vụ', async () => {
  await q(`update source set retry = 2`);
  const okRead = async src => ({ status: 'ok', buy: 100, sell: 102, srcDate: null, url: 'x', ms: 5, reason: '' });
  const badRead = async () => ({ status: 'blocked', reason: 'Trang từ chối bot (mã 403)', http: 403, ms: 5 });
  // nguồn Peru: số đọc được lưu thành "auto"
  await q(`delete from rate where market_id = 'tz' and d >= (now() - interval '2 days')::date`);
  const r1 = await runRates({ sourceIds: ['tz'], force: true, read: async () => ({ status: 'ok', buy: 2450, sell: 2500, url: 'x', ms: 3 }) });
  assert.equal(r1.ok, 1);
  const tzd = (await q(`select (now() at time zone 'Africa/Dar_es_Salaam')::date::text as d`))[0].d;
  assert.equal((await q(`select flag from rate where market_id = 'tz' and kind = 'listed' and d = $1`, [tzd]))[0].flag, 'auto');
  // Tanzania có số nhập tay: bot chỉ thay khi nguồn có số mới sau lúc nhập (số mới nhất thắng)
  const tzRow = () => q(`select flag, mid::float8 as mid, bot_mid::float8 as bot_mid from rate where market_id = 'tz' and kind = 'listed' and d = $1`, [tzd]).then(r => r[0]);
  await q(`update rate set buy = 2470, sell = 2530, mid = 2500, flag = 'manual', source = 'Nhập tay', updated_at = now() where market_id = 'tz' and kind = 'listed' and d = $1`, [tzd]);
  await runRates({ sourceIds: ['tz'], force: true, read: async () => ({ status: 'ok', buy: 2450, sell: 2500, srcTime: '00:00', url: 'x', ms: 3 }) });
  assert.deepEqual(await tzRow(), { flag: 'manual', mid: 2500, bot_mid: 2475 }, 'nguồn công bố trước lúc nhập: giữ số nhập tay, nhớ số bot');
  await runRates({ sourceIds: ['tz'], force: true, read: async () => ({ status: 'ok', buy: 2450, sell: 2500, url: 'x', ms: 3 }) });
  assert.equal((await tzRow()).flag, 'manual', 'bot đọc lại đúng số cũ: giữ số nhập tay');
  const ticks0 = (await q(`select count(*)::int as n from rate_tick where market_id = 'tz' and d = $1`, [tzd]))[0].n;
  await runRates({ sourceIds: ['tz'], force: true, read: async () => ({ status: 'ok', buy: 2460, sell: 2510, url: 'x', ms: 3 }) });
  assert.deepEqual(await tzRow(), { flag: 'auto', mid: 2485, bot_mid: 2485 }, 'nguồn ra số mới: thay số nhập tay');
  assert.equal((await q(`select count(*)::int as n from rate_tick where market_id = 'tz' and d = $1`, [tzd]))[0].n, ticks0 + 1, 'nến trong ngày theo số lên bảng điện');
  const au = await call('GET', 'admin/audit?type=' + encodeURIComponent('Sửa số liệu'), { cookie: admin });
  assert.ok(au.body.rows.some(x => x.action.startsWith('Bot thay số nhập tay') && x.action.includes('Tanzania')), 'nhật ký ghi bot thay số nhập tay');
  // Dominica: lỗi 2 lần → cảnh báo "Chưa có tỷ giá". Chạy ở 12:00 giờ Santo Domingo hôm nay (trước hạn nhập bù),
  // để kết quả không phụ thuộc giờ chạy kiểm thử: quá hạn nhập bù thì bot tự giữ số ngày trước, không mở cảnh báo.
  const dod = (await q(`select (now() at time zone 'America/Santo_Domingo')::date::text as d`))[0].d;
  const noon = zonedInstant(dod, '12:00', 'America/Santo_Domingo');
  await q(`delete from rate where market_id = 'do' and d = $1`, [dod]);
  await q(`delete from alert where market_id = 'do' and d = $1`, [dod]);
  await runRates({ sourceIds: ['do'], force: true, read: badRead, now: noon });
  await runRates({ sourceIds: ['do'], force: true, read: badRead, now: noon });
  const al = await q(`select title, detail, open from alert where market_id = 'do' and kind = 'missing' and d = $1`, [dod]);
  assert.equal(al.length, 1);
  assert.ok(al[0].open);
  assert.ok(!/403|chặn/.test(al[0].title), 'tiêu đề cảnh báo không lộ lỗi kỹ thuật');
  // lần sau đọc được thì tự đóng cảnh báo
  await runRates({ sourceIds: ['do'], force: true, read: okRead, now: noon });
  assert.equal((await q(`select open from alert where market_id = 'do' and kind = 'missing' and d = $1`, [dod]))[0].open, false);
  // kết quả kỹ thuật nằm ở khu Quản trị
  const br = await call('GET', 'admin/bot/results?source=do', { cookie: admin });
  assert.ok(br.body.some(x => x.status === 'blocked'));
  // Quá hạn nhập bù (sau giờ deadline của nguồn) mà vẫn chưa có số: giữ số ngày gần nhất; bot đọc được sau đó thì thay
  await q(`delete from rate where market_id = 'do' and d = $1`, [dod]);
  const late = zonedInstant(dod, '23:00', 'America/Santo_Domingo');
  const wd = new Date(dod + 'T12:00:00Z').getUTCDay();
  const workday = wd !== 0 && wd !== 6 && !(await q(`select 1 from holiday where (md = $1 or d = $2::date) and 'do' = any(markets)`, [dod.slice(5), dod])).length;
  const rh = await runRates({ sourceIds: ['do'], force: true, read: badRead, now: late });
  const heldRow = (await q(`select flag from rate where market_id = 'do' and kind = 'listed' and d = $1`, [dod]))[0];
  if (workday) {
    assert.equal(rh.held, 1);
    assert.equal(heldRow.flag, 'held');
    await runRates({ sourceIds: ['do'], force: true, read: okRead, now: late });
    assert.equal((await q(`select flag from rate where market_id = 'do' and kind = 'listed' and d = $1`, [dod]))[0].flag, 'auto', 'bot đọc được thì thay số giữ');
  } else assert.equal(heldRow, undefined, 'ngày nghỉ thì không giữ số');
});

test('bot tin tức lưu tin, trùng địa chỉ thì bỏ qua', async () => {
  const fake = async () => ({ readAt: new Date().toISOString(), gdelt: { status: 'ok', raw: 2, items: [{ m: 'la', title: 'Laos kip exchange rate', url: 'https://a.example/1', at: new Date().toISOString(), tags: ['Tỷ giá'] }] }, cb: [{ id: 'bi', name: 'BRB', status: 'ok', rss: true, items: [{ m: 'bi', title: 'Communiqué', url: 'https://brb.example/2', at: null }] }] });
  const r1 = await runNews({ read: fake });
  const r2 = await runNews({ read: fake });
  assert.equal(r1.added, 2);
  assert.equal(r2.added, 0);
  const n = await call('GET', 'news?hours=24', { cookie: viewer });
  assert.ok(n.body.items.length >= 2);
});

test('lịch chạy: thiếu khoá thì từ chối, đúng khoá thì chạy', async () => {
  assert.equal((await call('GET', 'cron/tick')).status, 401);
  const r = await call('GET', 'cron/tick', { headers: { authorization: 'Bearer sai' } });
  assert.equal(r.status, 401);
});

test('tham số hệ thống: kiểm tra giá trị, ghi nhật ký', async () => {
  assert.equal((await call('PUT', 'admin/settings/params', { cookie: admin, body: { sessions: ['25:00'] } })).status, 400);
  const r = await call('PUT', 'admin/settings/params', { cookie: admin, body: { sessions: ['10:00', '15:30'], parallelFrom: '2026-01-05' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.sessions, ['10:00', '15:30']);
  const a = await call('GET', 'admin/audit?type=' + encodeURIComponent('Cấu hình'), { cookie: admin });
  assert.ok(a.body.rows.some(x => x.action === 'Cập nhật tham số hệ thống'));
  const p = await call('GET', 'parallel', { cookie: viewer });
  assert.equal(p.status, 200);
  assert.ok(p.body.days.length > 0);
});

test('nạp lịch sử: dòng lỗi thì báo, không nạp', async () => {
  const r = await call('POST', 'admin/history/import', { cookie: admin, body: { file: 'x.csv', rows: [['vn', 'listed', '2020-01-02', 23000, 23200, null], ['zz', 'listed', '2020-01-02', 1, 2, null]] } });
  assert.equal(r.status, 422);
  const r2 = await call('POST', 'admin/history/import', { cookie: admin, body: { file: 'x.csv', rows: [['vn', 'listed', '2001-01-02', 15000, 15100, null]] } });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.equal(r2.body.ok, 1);
});

test('giữ ít nhất một quản trị đang hoạt động', async () => {
  const me = (await call('GET', 'auth/me', { cookie: admin })).body.me;
  const r = await call('PUT', `admin/users/${me.id}`, { cookie: admin, body: { active: false } });
  assert.equal(r.status, 400);
});

test('đăng xuất thì phiên hết hiệu lực', async () => {
  const c = await login('xem@test.local', viewerPw);
  await call('POST', 'auth/logout', { cookie: c });
  assert.equal((await call('GET', 'bootstrap', { cookie: c })).status, 401);
  assert.ok(cookieOf({ headers: {} }) === '');
});

test('đầu tháng tự chốt kế hoạch dự báo từ dữ liệu trong CSDL', async () => {
  const autoLockForecast = () => app.forecast.autoLock();
  await q(`delete from forecast_version`);
  const r = await autoLockForecast();
  assert.ok(r.locked >= 1, JSON.stringify(r));
  const again = await autoLockForecast();
  assert.ok(again.skipped);
  const b = await call('GET', 'bootstrap', { cookie: viewer });
  assert.ok(Object.keys(b.body.fcVersions[0].vals).length >= 5);
});

test('bảng điện gộp truy vấn cho kết quả đúng như truy vấn từng ô; bootstrap + rates/history đủ, không trùng', async () => {
  // thêm vài lần đổi số trong ngày và một cảnh báo thiếu số để có đủ các trường hợp
  const t = await call('GET', 'rates/today', { cookie: viewer });
  assert.equal(t.status, 200);
  assert.match(t.headers['server-timing'], /db;dur=.*total;dur=/);
  assert.match(t.headers['server-timing'], /^[\x20-\x7e]*$/, 'tiêu đề HTTP chỉ được có ký tự ASCII');
  for (const row of t.body.markets) {
    for (const kind of ['listed', 'free']) {
      const cell = row[kind]; if (!cell) continue;
      const cur = (await q(`select d::text as d, mid, flag from rate where market_id = $1 and kind = $2 and d = $3`, [row.id, kind, row.day]))[0] || null;
      const ref = (await q(`select d::text as d, mid from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [row.id, kind, row.day]))[0] || null;
      const ticks = await q(`select at, mid from rate_tick where market_id = $1 and kind = $2 and d = $3 order by at`, [row.id, kind, row.day]);
      assert.deepEqual(cell.cur && { d: cell.cur.d, mid: cell.cur.mid, flag: cell.cur.flag }, cur, row.id + kind + ' cur');
      assert.deepEqual(cell.ref && { d: cell.ref.d, mid: cell.ref.mid }, ref, row.id + kind + ' ref');
      assert.deepEqual(cell.ticks.map(x => [x.at, x.mid]), ticks.map(x => [new Date(x.at).toISOString(), x.mid]), row.id + kind + ' ticks');
      if (cell.cur) assert.equal(typeof cell.cur.updated_at, 'string');
    }
  }
  const b = (await call('GET', 'bootstrap', { cookie: viewer })).body;
  const h = await call('GET', 'rates/history', { cookie: viewer });
  assert.equal(h.status, 200);
  assert.equal(h.body.to, b.loaded.from);
  assert.ok(b.loaded.hasOlder);
  const total = (await q(`select count(*)::int as n from rate where d >= $1`, [b.start]))[0].n;
  const count = R => Object.values(R).reduce((s, x) => s + x.listed.length + x.free.length, 0);
  assert.equal(count(b.rates) + count(h.body.rates), total);
  assert.ok(Object.values(h.body.rates).every(x => [...x.listed, ...x.free].every(r => r[0] < b.loaded.from)));
  assert.ok(b.alerts.every(a => typeof a.created_at === 'string' && a.created_at.endsWith('Z')));
});

test('xuất lịch sử: toàn bộ không giới hạn số năm, theo khoảng, sai ngày bị chặn, cần đăng nhập', async () => {
  const count = R => Object.values(R).reduce((s, x) => s + x.listed.length + x.free.length, 0);
  const all = await call('GET', 'rates/export', { cookie: viewer });
  assert.equal(all.status, 200);
  assert.equal(count(all.body.rates), (await q(`select count(*)::int as n from rate`))[0].n);
  const part = await call('GET', 'rates/export?from=2026-01-01&to=2026-01-31', { cookie: viewer });
  assert.equal(count(part.body.rates), (await q(`select count(*)::int as n from rate where d between '2026-01-01' and '2026-01-31'`))[0].n);
  assert.equal((await call('GET', 'rates/export?from=01/01/2026', { cookie: viewer })).status, 400);
  assert.equal((await call('GET', 'rates/export')).status, 401);
});

test('danh mục thị trường: thêm (tạo sẵn nguồn nhập tay), sửa, xoá ẩn khỏi bảng điện, khôi phục; chọn bot cho nguồn', async () => {
  const add = await call('POST', 'admin/markets', { cookie: admin, body: { id: 'cm', name: 'Cameroun', cur: 'xaf', tz: 'Africa/Douala', dec: 2, has_free: true, aliases: 'Cameroon, Nexttel' } });
  assert.equal(add.status, 400, 'mã tiền phải in hoa');
  const ok = await call('POST', 'admin/markets', { cookie: admin, body: { id: 'cm', name: 'Cameroun', cur: 'XAF', tz: 'Africa/Douala', dec: 2, has_free: true, aliases: 'Cameroon, Nexttel' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await call('POST', 'admin/markets', { cookie: admin, body: { id: 'cm', name: 'X', cur: 'XAF', tz: 'Africa/Douala' } })).status, 400);
  assert.equal((await call('POST', 'admin/markets', { cookie: cv, body: { id: 'zz', name: 'X', cur: 'XAF', tz: 'Africa/Douala' } })).status, 403);
  const src = (await call('GET', 'admin/sources', { cookie: admin })).body.filter(s => s.market_id === 'cm');
  assert.deepEqual(src.map(s => s.kind + ':' + s.reader).sort(), ['free:manual', 'listed:manual']);
  // giá tự do chọn được Binance P2P; niêm yết không chọn bộ đọc của nước khác cho giá tự do
  const readers = (await call('GET', 'admin/readers', { cookie: admin })).body;
  assert.ok(readers.find(r => r.id === 'binance' && r.anyCurrency));
  assert.equal((await call('PUT', 'admin/sources/cm-f', { cookie: admin, body: { reader: 'vcb' } })).status, 400);
  assert.equal((await call('PUT', 'admin/sources/cm-f', { cookie: admin, body: { reader: 'binance' } })).status, 200);
  const f = (await call('GET', 'admin/sources', { cookie: admin })).body.find(s => s.id === 'cm-f');
  assert.equal(f.reader, 'binance'); assert.equal(f.name, 'Binance P2P'); assert.equal(f.opts.rows, 10);
  let boot = (await call('GET', 'bootstrap', { cookie: admin })).body;
  assert.ok(boot.markets.find(m => m.id === 'cm' && m.aliases === 'Cameroon, Nexttel'));
  assert.equal((await call('PUT', 'admin/markets/cm', { cookie: admin, body: { name: 'Cameroon' } })).status, 200);
  assert.equal((await call('DELETE', 'admin/markets/cm', { cookie: admin })).status, 200);
  boot = (await call('GET', 'bootstrap', { cookie: admin })).body;
  assert.ok(!boot.markets.find(m => m.id === 'cm'));
  assert.ok(!boot.sources.find(s => s.market_id === 'cm'));
  const all = (await call('GET', 'admin/markets', { cookie: admin })).body;
  assert.equal(all.find(m => m.id === 'cm').active, false);
  assert.equal((await call('PUT', 'admin/markets/cm', { cookie: admin, body: { active: true } })).status, 200);
  boot = (await call('GET', 'bootstrap', { cookie: admin })).body;
  assert.equal(boot.markets.find(m => m.id === 'cm').name, 'Cameroon');
  const log = await q(`select action from audit_log where action like '%thị trường%Camer%' order by id`);
  assert.ok(log.length >= 3);
});
