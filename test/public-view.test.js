// Kiểm thử chế độ xem không cần đăng nhập: công tắc, dữ liệu được lọc, API nội bộ vẫn khoá, giới hạn tần suất, thống kê.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { call, login } from './helpers.js';
import { container } from '../server/main/container.js';

const app = container();
const q = (text, params) => app.db.query(text, params);

process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'KhoiTao2026x';
process.env.CRON_SECRET = 'bi-mat-thu-nghiem-123';

let admin, cv, viewer;
const PUBLIC = ['public/bootstrap', 'public/rates/today', 'public/rates/history'];
// API nội bộ phải luôn cần đăng nhập, kể cả khi bật xem công khai
const INTERNAL = ['bootstrap', 'rates/today', 'rates/history', 'rates/edits', 'parallel', 'news', 'admin/overview', 'admin/users', 'admin/sources',
  'admin/audit', 'admin/history', 'admin/bot/results', 'admin/bot/news', 'admin/public-view/stats'];
const ip = n => ({ 'x-forwarded-for': '10.0.0.' + n });
const setPv = pv => call('PUT', 'admin/settings/params', { cookie: admin, body: { publicView: pv } });

async function firstLogin(email, temp, next) {
  const c = await login(email, temp);
  const r = await call('POST', 'auth/password', { cookie: c, body: { current: temp, next } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}

before(async () => {
  admin = await firstLogin('admin@test.local', 'KhoiTao2026x', 'QuanTri2026moi');
  const u1 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'cv@test.local', name: 'Chuyên viên A', unit: 'P.ĐTTC', role: 'cv' } });
  cv = await firstLogin('cv@test.local', u1.body.tempPassword, 'ChuyenVien2026');
  const u2 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'xem@test.local', name: 'Người xem B', unit: 'P.KH', role: 'viewer' } });
  viewer = await firstLogin('xem@test.local', u2.body.tempPassword, 'NguoiXem2026');
  assert.equal((await call('POST', 'admin/history/sample', { cookie: admin })).status, 200);
});

test('mặc định tắt: API công khai trả 401 như khi chưa đăng nhập', async () => {
  for (const p of PUBLIC) {
    const r = await call('GET', p, { headers: ip(1) });
    assert.equal(r.status, 401, p);
    assert.equal(r.body.error, (await call('GET', 'bootstrap')).body.error);
  }
});

test('chưa đăng nhập thì không đọc được API nội bộ, kể cả khi đã bật xem công khai', async () => {
  for (const on of [false, true]) {
    assert.equal((await setPv({ enabled: on })).status, 200);
    for (const p of INTERNAL) assert.equal((await call('GET', p, { headers: ip(2) })).status, 401, p + ' khi bật=' + on);
  }
  await setPv({ enabled: false });
});

test('chỉ Quản trị bật được công tắc; có ghi nhật ký', async () => {
  assert.equal((await call('PUT', 'admin/settings/params', { cookie: cv, body: { publicView: { enabled: true } } })).status, 403);
  assert.equal((await call('PUT', 'admin/settings/params', { cookie: viewer, body: { publicView: { enabled: true } } })).status, 403);
  const r = await setPv({ enabled: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.publicView.enabled, true);
  const a = await call('GET', 'admin/audit?type=' + encodeURIComponent('Cấu hình'), { cookie: admin });
  assert.ok(a.body.rows.some(x => JSON.stringify(x).includes('publicView.enabled')));
});

test('bật: chỉ có tỷ giá, biểu đồ, tin tức; không có kế hoạch, dự báo, cảnh báo, nguồn, người nhập, tham số nội bộ', async () => {
  await setPv({ enabled: true });
  // chuyên viên nhập tay một số: bản công khai không được lộ là số nhập tay
  const d = (await q(`select (now() at time zone 'America/Port-au-Prince')::date::text as d`))[0].d;
  const prev = (await q(`select mid from rate where market_id = 'ht' and kind = 'listed' and d < $1 order by d desc limit 1`, [d]))[0];
  const m = await call('POST', 'rates/manual', { cookie: cv, body: { market: 'ht', kind: 'listed', d, buy: +(prev.mid * 0.995).toFixed(2), sell: +(prev.mid * 1.005).toFixed(2), reason: 'Lấy số tại quầy, ghi chú nội bộ XYZ' } });
  assert.equal(m.status, 200, JSON.stringify(m.body));

  const b = await call('GET', 'public/bootstrap', { headers: ip(3) });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.deepEqual(Object.keys(b.body).sort(), ['env', 'holidays', 'loaded', 'markets', 'ohlc', 'params', 'rates', 'serverNow', 'start', 'today'].sort());
  assert.deepEqual(Object.keys(b.body.params).sort(), ['bootYears', 'historyYears', 'liveRefreshMinutes', 'news', 'p2pSnapshot', 'sessions']);
  assert.equal(b.body.markets.length, 9);
  assert.ok(b.body.rates.vn.listed.length > 200);
  assert.ok(Object.values(b.body.rates).every(x => [...x.listed, ...x.free].every(t => t.length === 4)));

  const t = await call('GET', 'public/rates/today', { headers: ip(3) });
  assert.equal(t.status, 200);
  const ht = t.body.markets.find(x => x.id === 'ht');
  assert.equal(ht.listed.status, 'ok');
  assert.equal(ht.listed.cur.flag, undefined);
  assert.equal(ht.listed.source, null);
  assert.ok(t.body.markets.every(x => ![x.listed?.status, x.free?.status].some(s => s === 'manual' || s === 'wait_manual')));
  assert.ok(t.body.markets.every(x => !x.free || (x.free.source === null && !x.free.cur?.flag)));

  const h = await call('GET', 'public/rates/history', { headers: ip(3) });
  assert.equal(h.status, 200);
  for (const r of [b, t, h]) {
    const s = JSON.stringify(r.body);
    for (const w of ['Nhập tay', 'manual', 'XYZ', 'Chuyên viên', 'plans', 'fcVersions', 'alerts', 'thr', 'auth', 'forecast', 'reader', 'url']) assert.ok(!s.includes(w), 'lộ ' + w);
  }
});

test('giá tự do và tin tức xem được khi bật; tắt thì đóng như API nội bộ', async () => {
  await setPv({ enabled: true });
  const b = await call('GET', 'public/bootstrap', { headers: ip(4) });
  assert.ok(b.body.markets.some(x => x.has_free));
  assert.ok(Object.values(b.body.rates).some(x => x.free.length > 0));
  const t = await call('GET', 'public/rates/today', { headers: ip(4) });
  assert.ok(t.body.markets.some(x => x.free));
  const n = await call('GET', 'public/news?hours=48', { headers: ip(4) });
  assert.equal(n.status, 200, JSON.stringify(n.body));
  assert.deepEqual(Object.keys(n.body).sort(), ['hours', 'items', 'updatedAt']);
  assert.equal(n.body.hours, 48);
  assert.ok(Array.isArray(n.body.items));
  assert.equal((await call('GET', 'news', { headers: ip(4) })).status, 401);
  assert.equal((await call('POST', 'public/news', { headers: ip(4) })).status, 405);
  // không có API xuất file công khai
  assert.equal((await call('GET', 'public/export', { headers: ip(4) })).status, 404);
  await setPv({ enabled: false });
  assert.equal((await call('GET', 'public/news', { headers: ip(4) })).status, 401);
});

test('API công khai chỉ đọc: không nhận phương thức ghi', async () => {
  assert.equal((await call('POST', 'public/bootstrap', { headers: ip(5) })).status, 405);
});

test('giới hạn tần suất theo khách, khách khác không bị ảnh hưởng', async () => {
  await setPv({ enabled: true, perMinute: 10 });
  const st = [];
  for (let k = 0; k < 12; k++) st.push((await call('GET', 'public/rates/today', { headers: ip(6) })).status);
  assert.deepEqual(st.slice(0, 10), new Array(10).fill(200));
  assert.equal(st[11], 429);
  assert.equal((await call('GET', 'public/rates/today', { headers: ip(7) })).status, 200);
  await setPv({ perMinute: 60 });
});

test('thống kê lượt xem ẩn danh chỉ Quản trị xem; không lưu IP', async () => {
  const r = await call('GET', 'admin/public-view/stats', { cookie: admin });
  assert.equal(r.status, 200);
  assert.ok(r.body.days[0].opens >= 2);
  assert.ok(r.body.days[0].visitors >= 2);
  assert.ok(r.body.days[0].limited >= 1);
  assert.equal((await call('GET', 'admin/public-view/stats', { cookie: viewer })).status, 403);
  assert.equal((await call('GET', 'admin/public-view/stats', { cookie: cv })).status, 403);
  const rows = await q('select visitor from public_hit');
  assert.ok(rows.length > 0 && rows.every(x => /^[0-9a-f]{32}$/.test(x.visitor) && !x.visitor.includes('10.0.0')));
});

test('tắt lại thì API công khai trả 401, người đã đăng nhập vẫn dùng bình thường', async () => {
  await setPv({ enabled: false });
  for (const p of PUBLIC) assert.equal((await call('GET', p, { headers: ip(8) })).status, 401, p);
  assert.equal((await call('GET', 'rates/today', { cookie: viewer })).status, 200);
});

test('tham số công khai: kiểm tra giới hạn', async () => {
  assert.equal((await setPv({ perMinute: 5 })).status, 400);
  assert.equal((await setPv({ keepDays: 1 })).status, 400);
});
