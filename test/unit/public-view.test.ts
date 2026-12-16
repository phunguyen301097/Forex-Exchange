// Quy tắc lọc dữ liệu của chế độ xem không cần đăng nhập (thuần, không CSDL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicBoard, publicCell, publicRates, publicStatus } from '../../server/modules/public-view/domain/policy.js';

const pv = (showFree: boolean) => ({ enabled: true, showFree, perMinute: 60, keepDays: 90 });

test('trạng thái công khai không phân biệt nhập tay', () => {
  assert.equal(publicStatus('manual'), 'ok');
  assert.equal(publicStatus('wait_manual'), 'pending');
  assert.equal(publicStatus('missing'), 'missing');
});

test('ô bảng điện bỏ cờ, nguồn, giờ nguồn', () => {
  const c = publicCell({ status: 'manual', cur: { d: '2026-12-16', buy: 1, sell: 2, mid: 1.5, flag: 'manual', source: 'Nhập tay', src_time: '09:00', updated_at: 'x' },
    ref: { d: '2026-12-15', buy: 1, sell: 2, mid: 1.4, source: 'VCB' }, ticks: [{ at: 'a', buy: 1, sell: 2, mid: 1.5 }], source: 'VCB', runAt: '09:00' });
  assert.equal(c.status, 'ok');
  assert.deepEqual(c.cur, { d: '2026-12-16', buy: 1, sell: 2, mid: 1.5, source: '', updated_at: 'x' });
  assert.equal(c.ref?.source, '');
  assert.equal(c.source, null);
  assert.equal(c.runAt, null);
});

test('chuỗi theo ngày bỏ cờ, nguồn; giá tự do theo tham số', () => {
  const g = { vn: { listed: [['2026-12-15', 1, 2, 1.5, 'manual', 'Nhập tay']], free: [['2026-12-15', null, null, 1.7, 'auto', 'Binance']] } } as any;
  assert.deepEqual(publicRates(g, pv(false)), { vn: { listed: [['2026-12-15', 1, 2, 1.5]], free: [] } });
  assert.deepEqual(publicRates(g, pv(true)).vn.free, [['2026-12-15', null, null, 1.7]]);
});

test('bảng điện: không có giá tự do khi tắt, không có giờ bot chạy', () => {
  const cell = { status: 'ok' as const, cur: null, ref: null, ticks: [], source: 'x', runAt: null };
  const t = { now: 'n', lastRun: 'l', refreshMinutes: 10, markets: [{ id: 'la', localDate: 'd', day: 'd', workday: true, sessions: [], listed: cell, free: cell }] };
  assert.equal(publicBoard(t, pv(false)).markets[0].free, undefined);
  assert.ok(publicBoard(t, pv(true)).markets[0].free);
  assert.equal(publicBoard(t, pv(true)).lastRun, null);
});
