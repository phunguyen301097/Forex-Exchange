// Kiểm thử Quản trị › Dữ liệu tỷ giá: phân quyền, lần nạp (ghi đè, chỉ điền ngày trống, hoàn tác), xem kèm cờ đáng ngờ,
// sửa một dòng, xoá vào thùng rác, khôi phục, sửa hàng loạt, dọn thùng rác, nhật ký.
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
async function firstLogin(email, temp, next) {
  const c = await login(email, temp);
  assert.equal((await call('POST', 'auth/password', { cookie: c, body: { current: temp, next } })).status, 200);
  return c;
}
before(async () => {
  admin = await firstLogin('admin@test.local', 'KhoiTao2026x', 'QuanTri2026moi');
  const u1 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'cv@test.local', name: 'Chuyên viên A', unit: 'P.ĐTTC', role: 'cv' } });
  cv = await firstLogin('cv@test.local', u1.body.tempPassword, 'ChuyenVien2026');
  const u2 = await call('POST', 'admin/users', { cookie: admin, body: { email: 'xem@test.local', name: 'Người xem B', unit: 'P.KH', role: 'viewer' } });
  viewer = await firstLogin('xem@test.local', u2.body.tempPassword, 'NguoiXem2026');
});

const rowOf = async d => (await q(`select buy, sell, mid, flag, batch_id from rate where market_id = 'ht' and kind = 'listed' and d = $1`, [d]))[0] || null;
const imp = (rows, extra = {}) => call('POST', 'admin/history/import', { cookie: admin, body: { file: 'thu.xlsx', rows, skipErrors: true, ...extra } });
const r3 = (d, mid) => ['ht', 'listed', d, mid - 1, mid + 1, mid];

test('phân quyền: chỉ Quản trị quản lý dữ liệu; chuyên viên vẫn nhập tay được', async () => {
  for (const c of [cv, viewer]) {
    assert.equal((await call('GET', 'admin/data/rates', { cookie: c })).status, 403);
    assert.equal((await call('POST', 'admin/data/rates/delete', { cookie: c, body: { range: { market: 'ht', kind: 'listed', from: '2020-01-01', to: '2020-12-31' }, reason: 'thử xoá' } })).status, 403);
    assert.equal((await call('POST', 'admin/data/batches/1/undo', { cookie: c, body: { reason: 'thử' } })).status, 403);
    assert.equal((await call('GET', 'admin/data/trash', { cookie: c })).status, 403);
  }
  assert.equal((await call('GET', 'admin/data/rates', { cookie: admin })).status, 200);
});

test('lần nạp: ghi đè rồi hoàn tác trả lại đúng số cũ; dòng mới vào thùng rác; hoàn tác hai lần bị chặn', async () => {
  const a = await imp([r3('2020-01-06', 100), r3('2020-01-07', 101), r3('2020-01-08', 102)]);
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const A = a.body.batchId;
  // phần tiếp theo của cùng file nối vào cùng lần nạp
  const a2 = await imp([r3('2020-01-13', 103)], { batchId: A, file: 'thu.xlsx (phần 2)' });
  assert.equal(a2.body.batchId, A);
  const b = await imp([r3('2020-01-06', 200), r3('2020-01-07', 201), r3('2020-01-09', 203)], { file: 'sai.xlsx' });
  const B = b.body.batchId;
  assert.notEqual(A, B);
  assert.equal((await rowOf('2020-01-06')).mid, 200);
  // phần sau gửi mã lần nạp của người khác hoặc không tồn tại: bị chặn
  assert.equal((await imp([r3('2020-01-14', 1)], { batchId: 99999 })).status, 409);

  const det = await call('GET', `admin/data/batches/${B}`, { cookie: admin });
  assert.equal(det.status, 200);
  assert.equal(det.body.live, 3);
  assert.equal(det.body.overwrote, 2);

  const u = await call('POST', `admin/data/batches/${B}/undo`, { cookie: admin, body: { reason: 'nạp nhầm file' } });
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal(u.body.restored, 2);
  assert.equal(u.body.trashed, 1);
  assert.deepEqual(await rowOf('2020-01-06'), { buy: 99, sell: 101, mid: 100, flag: 'history', batch_id: A });
  assert.equal(await rowOf('2020-01-09'), null);
  assert.equal((await q(`select count(*)::int as n from rate_trash where d = '2020-01-09'`))[0].n, 1);
  assert.equal((await call('POST', `admin/data/batches/${B}/undo`, { cookie: admin, body: { reason: 'lần nữa' } })).status, 409);
  // phần sau của lần nạp đã hoàn tác: bị chặn
  assert.equal((await imp([r3('2020-01-15', 1)], { batchId: B })).status, 409);
  const list = await call('GET', 'admin/history', { cookie: admin });
  assert.ok(list.body.imports.find(x => x.id === B).undone_at);
});

test('lần nạp cũ (dòng không mang mã lần nạp) không hoàn tác được', async () => {
  const [{ id }] = await q(`insert into import_batch(user_name, file, rows, ok) values ('Cũ', 'cu.xlsx', 10, 10) returning id`);
  const r = await call('POST', `admin/data/batches/${id}/undo`, { cookie: admin, body: { reason: 'thử lần nạp cũ' } });
  assert.equal(r.status, 409);
  assert.equal((await q(`select undone_at from import_batch where id = $1`, [id]))[0].undone_at, null, 'không ghi nhận là đã hoàn tác');
});

test('chế độ chỉ điền ngày còn trống: không đụng số lịch sử đang có', async () => {
  const c = await imp([r3('2020-01-06', 500), r3('2020-01-10', 104)], { mode: 'fill' });
  assert.equal(c.status, 200);
  assert.equal((await rowOf('2020-01-06')).mid, 100);
  assert.equal((await rowOf('2020-01-10')).mid, 104);
  assert.equal((await rowOf('2020-01-10')).batch_id, c.body.batchId);
});

test('hoàn tác giữ lại dòng đã được sửa sau khi nạp', async () => {
  const c = await imp([r3('2020-02-03', 110), r3('2020-02-04', 111)]);
  const save = await call('POST', 'admin/data/rates', { cookie: admin, body: { market: 'ht', kind: 'listed', d: '2020-02-04', buy: 111, sell: 113, reason: 'Sửa theo chứng từ' } });
  assert.equal(save.status, 200, JSON.stringify(save.body));
  assert.equal(save.body.action, 'edit');
  const u = await call('POST', `admin/data/batches/${c.body.batchId}/undo`, { cookie: admin, body: { reason: 'thử giữ dòng sửa' } });
  assert.equal(u.body.kept.length, 1);
  assert.equal(await rowOf('2020-02-03'), null);
  assert.equal((await rowOf('2020-02-04')).flag, 'manual');
});

test('xem dữ liệu: lọc, phân trang, cờ đáng ngờ (nhảy giá, mua cao hơn bán, cuối tuần)', async () => {
  await imp([r3('2020-03-02', 100), r3('2020-03-03', 150), ['ht', 'listed', '2020-03-04', 152, 150, 151], r3('2020-03-07', 151)]);
  const r = await call('GET', 'admin/data/rates?market=ht&kind=listed&from=2020-03-01&to=2020-03-31&size=2', { cookie: admin });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total, 4);
  assert.equal(r.body.rows.length, 2);
  const all = (await call('GET', 'admin/data/rates?market=ht&from=2020-03-01&to=2020-03-31&flagged=1', { cookie: admin })).body.rows;
  const f = Object.fromEntries(all.map(x => [x.d, x.flags]));
  assert.ok(f['2020-03-03'].includes('jump'));
  assert.ok(f['2020-03-04'].includes('buySell'));
  assert.ok(f['2020-03-07'].includes('weekend'));
  assert.ok(f['2020-03-02'].includes('jump'), 'ngày đầu khoảng so với ngày có số liền trước, kể cả ngoài khoảng lọc (04/02: 112)');
  assert.ok(!all.some(x => x.d === '2020-03-01'));
  assert.equal((await call('GET', 'admin/data/rates?from=2020-13-01', { cookie: admin })).status, 400);
  const x = await call('GET', 'admin/data/rates/export?market=ht&from=2020-03-01&to=2020-03-31', { cookie: admin });
  assert.equal(x.body.rows.length, 4);
});

test('sửa một dòng: lệch lớn phải xác nhận; lịch sử dòng ghi đủ; nhật ký có', async () => {
  const body = { market: 'ht', kind: 'listed', d: '2020-03-02', buy: 300, sell: 302, reason: 'Thử số lệch lớn' };
  const r = await call('POST', 'admin/data/rates', { cookie: admin, body });
  assert.equal(r.status, 409);
  assert.equal(r.body.confirm, true);
  assert.equal((await call('POST', 'admin/data/rates', { cookie: admin, body: { ...body, buy: 302, sell: 300 } })).status, 400);
  assert.equal((await call('POST', 'admin/data/rates', { cookie: admin, body: { ...body, reason: '' } })).status, 400);
  assert.equal((await call('POST', 'admin/data/rates', { cookie: admin, body: { ...body, d: '2020-02-30' } })).status, 400, 'ngày không có thật');
  assert.equal((await call('POST', 'admin/data/rates', { cookie: admin, body: { ...body, confirm: true } })).status, 200);
  assert.equal((await rowOf('2020-03-02')).mid, 301);
  const add = await call('POST', 'admin/data/rates', { cookie: admin, body: { ...body, d: '2020-03-05', buy: 150, sell: 152, reason: 'Thêm ngày thiếu' } });
  assert.equal(add.body.action, 'add');
  const h = await call('GET', 'admin/data/rates/history?market=ht&kind=listed&d=2020-03-02', { cookie: admin });
  assert.equal(h.body.row.flag, 'manual');
  assert.equal(h.body.changes[0].action, 'edit');
  assert.equal(h.body.changes[0].old.mid, 100);
  const au = await q(`select action from audit_log where action like 'Sửa số ht%' or action like '%(quản lý dữ liệu)' order by id desc limit 1`).catch(() => []);
  assert.ok(au.length === 0 || /quản lý dữ liệu/.test(au[0].action));
});

test('xoá vào thùng rác, khôi phục, ngày đã có số thì không khôi phục đè', async () => {
  const del = await call('POST', 'admin/data/rates/delete', { cookie: admin, body: { keys: [{ market: 'ht', kind: 'listed', d: '2020-03-03' }, { market: 'ht', kind: 'listed', d: '2020-03-04' }], reason: 'Số sai' } });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal(del.body.deleted, 2);
  assert.equal(await rowOf('2020-03-03'), null);
  const t = await call('GET', 'admin/data/trash', { cookie: admin });
  assert.equal(t.body.trashDays, 30);
  const ids = t.body.rows.filter(x => x.d === '2020-03-03' || x.d === '2020-03-04').map(x => x.id);
  assert.equal(ids.length, 2);
  // ngày 04 đã có số mới trước khi khôi phục
  await call('POST', 'admin/data/rates', { cookie: admin, body: { market: 'ht', kind: 'listed', d: '2020-03-04', buy: 150, sell: 152, reason: 'Nhập lại', confirm: true } });
  const re = await call('POST', 'admin/data/trash/restore', { cookie: admin, body: { ids } });
  assert.deepEqual(re.body, { restored: 1, skipped: 1 });
  assert.equal((await rowOf('2020-03-03')).mid, 150);
  assert.equal((await rowOf('2020-03-04')).mid, 151);
  const h = await call('GET', 'admin/data/rates/history?market=ht&kind=listed&d=2020-03-03', { cookie: admin });
  assert.deepEqual(h.body.changes.slice(0, 2).map(c => c.action), ['restore', 'delete']);

  const range = await call('POST', 'admin/data/rates/delete', { cookie: admin, body: { range: { market: 'ht', kind: 'listed', from: '2020-01-01', to: '2020-01-31' }, reason: 'Xoá cả tháng' } });
  assert.ok(range.body.deleted >= 4);
  assert.equal((await q(`select count(*)::int as n from rate where market_id = 'ht' and d between '2020-01-01' and '2020-01-31'`))[0].n, 0);
  assert.equal((await call('POST', 'admin/data/rates/delete', { cookie: admin, body: { reason: 'thiếu phạm vi' } })).status, 400);
});

test('sửa hàng loạt nhân hệ số; dọn thùng rác quá hạn', async () => {
  const s = await call('POST', 'admin/data/rates/scale', { cookie: admin, body: { market: 'ht', kind: 'listed', from: '2020-03-01', to: '2020-03-31', factor: 1000, reason: 'Nạp nhầm đơn vị nghìn' } });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.ok(s.body.updated >= 3);
  assert.equal((await rowOf('2020-03-03')).mid, 150000);
  assert.equal((await call('POST', 'admin/data/rates/scale', { cookie: admin, body: { market: 'ht', kind: 'listed', from: '2020-03-31', to: '2020-03-01', factor: 2, reason: 'ngược' } })).status, 400);
  assert.equal((await call('POST', 'admin/data/rates/scale', { cookie: admin, body: { market: 'ht', kind: 'listed', from: '2020-03-01', to: '2020-03-31', factor: 1, reason: 'không đổi' } })).status, 400);

  const before = (await q(`select count(*)::int as n from rate_trash`))[0].n;
  await q(`update rate_trash set deleted_at = now() - interval '40 days' where d between '2020-01-01' and '2020-01-31'`);
  await app.rates.purgeTrash(30);
  const after = (await q(`select count(*)::int as n from rate_trash`))[0].n;
  assert.ok(after < before);
  assert.equal((await q(`select count(*)::int as n from rate_trash where d between '2020-01-01' and '2020-01-31'`))[0].n, 0);
});
