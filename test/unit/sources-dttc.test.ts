// Kiểm thử các sửa theo góp ý P.ĐTTC 16/12: BCEL theo dòng mệnh giá, robots.txt có ký tự đại diện, tham số bộ đọc, dòng giữ số ngày trước.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBcel, parseRobots, robotsMatch } from '../../server/modules/sources/infrastructure/rate-readers.js';
import { cleanOpts, optsOf } from '../../shared/contracts/readers.js';
import { botDecision } from '../../server/modules/rates/domain/rate.js';
import { mergeSourcePatch } from '../../server/modules/sources/domain/schedule.js';
import { publicStatus } from '../../server/modules/public-view/domain/policy.js';

const BCEL = `<html><body><h3>Buy Rates</h3><table><tr><th>NOTE</th><th>BILL</th><th>EFT</th><th>Sell Rates</th></tr>
<tr><td>US Dollar</td><td>USD 1-20</td><td>22,407</td><td>22,408</td><td>22,410</td><td>22,729</td></tr>
<tr><td>US Dollar</td><td>USD 50-100</td><td>22,408</td><td>22,409</td><td>22,411</td><td>22,730</td></tr>
</table><p>Date: 2026-12-16</p>${' '.repeat(2000)}</body></html>`;

test('BCEL: lấy dòng USD 50-100, mua cột BILL, bán cột Sell Rates; đổi được dòng và cột bằng tham số', () => {
  const r = parseBcel({ txt: BCEL }, cleanOpts('bcel', {}));
  assert.equal(r.buy, 22409); assert.equal(r.sell, 22730); assert.equal(r.date, '2026-12-16');
  const r2 = parseBcel({ txt: BCEL }, cleanOpts('bcel', { row: '1-20', buyCol: 'NOTE' }));
  assert.equal(r2.buy, 22407); assert.equal(r2.sell, 22729);
});

test('robots.txt: dòng có * và $ được hiểu đúng, nên bot tôn trọng Disallow: */bapi/', () => {
  assert.equal(robotsMatch('*/bapi/', '/bapi/c2c/v1/public/c2c/agent/quote-price?fiat=VND'), true);
  assert.equal(robotsMatch('*/bapi/fe/', '/bapi/c2c/v1/x'), false);
  assert.equal(robotsMatch('/a$', '/a'), true);
  assert.equal(robotsMatch('/a$', '/ab'), false);
  assert.equal(robotsMatch('/private', '/private/x'), true);
  const rules = parseRobots('User-agent: *\nDisallow: */bapi/\nAllow: */bapi/fe/\n');
  assert.deepEqual(rules, [['disallow', '*/bapi/'], ['allow', '*/bapi/fe/']]);
});

test('tham số bộ đọc: mặc định, bỏ khoá lạ, giữ trong khoảng; nguồn nhập tay không có tham số', () => {
  assert.deepEqual(cleanOpts('bcel', { row: 'x', hack: 1 }), { row: '50-100', buyCol: 'BILL', buyPct: 100, sellPct: 100 });
  assert.equal(cleanOpts('cbm', { buyPct: '99.7' }).buyPct, 99.7);
  assert.equal(cleanOpts('binance', { rows: 99 }).rows, 20);
  assert.deepEqual(optsOf('manual'), []);
});

test('sửa nguồn: gộp tham số và hạn nhập bù với cấu hình cũ', () => {
  const s = { reader: 'cbm', name: 'CBM', lvl: 'API', rule: null, run_at: '10:00', run_at2: null, lag: 0, retry: 3, gap: 10, fallback: 'Nhập tay', enabled: true, deadline: '17:30', opts: { buyPct: 99.7, sellPct: 100.3 } };
  const v = mergeSourcePatch(s, { deadline: '16:00', opts: { sellPct: 101 } });
  assert.equal(v.deadline, '16:00');
  assert.deepEqual(v.opts, { buyPct: 99.7, sellPct: 101 });
  assert.deepEqual(mergeSourcePatch(s, {}).opts, { buyPct: 99.7, sellPct: 100.3 });
});

test('dòng "Giữ số ngày trước": bot được thay bằng số đọc được; xem công khai hiện như có số', () => {
  assert.equal(botDecision({ flag: 'held', mid: 25300, bot_mid: null, bot_src_time: null } as any, { d: '2026-12-16', mid: 25310, srcTime: null } as any), 'write');
  assert.equal(publicStatus('held'), 'ok');
});
