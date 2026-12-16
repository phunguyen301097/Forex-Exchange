import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlanSheet, suggestEff, fromYearPct, buySell, planSheet, unitLabel, matchUnit } from '../../src/features/plan/plan-template.js';

const markets = [{ id: 'vn', name: 'Việt Nam', cur: 'VND', aliases: 'Viet Nam, VTG HO' }, { id: 'la', name: 'Lào', cur: 'LAK', aliases: 'STL' }, { id: 'do', name: 'Dominica', cur: 'DOP', aliases: '' }];
const head = ['', '', 'Mất giá cả năm (tỷ giá cuối kì)', 'Tháng 12 năm trước', ...[...Array(12)].map((_, k) => 'Tháng ' + (k + 1))];
const v1 = fromYearPct(100, 12), v2 = v1.map((x, k) => (k >= 3 ? x * 1.01 : x));
const { buy, sell } = buySell(v1, 0.725);

test('đọc mẫu KH năm: nhiều đơn vị, nhiều phiên bản, bỏ phiên bản trống, khớp mã đơn vị', () => {
  const rows = [[], ['TỶ GIÁ TRUNG BÌNH MUA VÀ BÁN CUỐI THÁNG'], [], head,
    ['VTG HO (Việt Nam)', 'Ver 1_KH đầu năm 2027', '12%', 100, ...v1],
    ['', '% tăng hàng thàng', '', '', ...v1.map(() => '0.9%')],
    ['', '%tăng lũy kế', '', '', ...v1.map(() => '1%')],
    ['', 'Tỷ giá mua', '', 99, ...buy], ['', 'Tỷ giá bán', '', 101, ...sell],
    ['', 'Ver 2_ Cập nhật Quý 2', '', 100, ...v2],
    ['', '% tăng hàng thàng'], ['', 'Tỷ giá mua'], ['', 'Tỷ giá bán'],
    ['', 'Ver 3_ Cập nhật 6T cuối năm'], ['', 'Tỷ giá mua'],
    ['XYZ (Cameroun)', 'Ver 1_KH đầu năm 2027', '', 50, ...v1.slice(0, 6)],
  ];
  const b = parsePlanSheet('KH năm 2027', rows as never, markets);
  assert.equal(b.length, 2);
  assert.equal(b[0].market, 'vn'); assert.equal(b[0].year, 2027);
  assert.deepEqual(b[0].versions.map(v => v.name), ['Ver 1_KH đầu năm 2027', 'Ver 2_ Cập nhật Quý 2']);
  assert.ok(b[0].versions[0].buy && b[0].versions[0].sell);
  assert.equal(b[0].versions[1].buy, null);
  assert.equal(b[1].market, null);
  assert.equal(b[1].bad.length, 1);
  assert.equal(suggestEff(2027, null, v1), '2027-01-01');
  assert.equal(suggestEff(2027, v1, v2), '2027-04-01');
});

test('mất giá cả năm: tháng 12 bằng gốc nhân (1 + %), tăng đều theo tháng', () => {
  assert.ok(Math.abs(v1[11] - 112) < 1e-9);
  assert.ok(Math.abs(v1[1] / v1[0] - v1[0] / 100) < 1e-12);
});

test('file xuất theo mẫu đọc lại được, giữ tên phiên bản', () => {
  const sh = planSheet(2027, [{ m: { id: 'vn', name: 'Việt Nam', dec: 0, unit: unitLabel(markets[0]) }, versions: [{ name: 'Ver 1_KH đầu năm 2027', v: 1, base: 100, vals: v1, buy, sell, draft: false, eff: '2027-01-01' }] },
    { m: { id: 'do', name: 'Dominica', dec: 2, unit: unitLabel(markets[2]) }, versions: [] }]);
  assert.equal(sh.name, 'KH năm 2027');
  const raw = sh.rows.map(r => r.map(c => (c && typeof c === 'object' ? c.v : c)));
  const b = parsePlanSheet(sh.name, raw as never, markets);
  assert.equal(b.length, 1);
  assert.equal(b[0].label, 'VTG HO (Việt Nam)');
  assert.equal(b[0].versions[0].name, 'Ver 1_KH đầu năm 2027');
  assert.ok(Math.abs(b[0].versions[0].vals[11] - 112) < 1e-9);
  assert.equal(matchUnit('Dominica', markets), 'do');
});
