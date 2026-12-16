// File "Input tỷ giá" của P.ĐTTC: mỗi sheet một thị trường; ngày cuối tuần chỉ giữ khi số khác ngày trước.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findHeader, matchMarket, sheetRows, isLongTemplate } from '../../src/features/admin/history/input-file.js';

const MK = [
  { id: 'vn', name: 'Việt Nam', aliases: 'Viet Nam, VN', cur: 'VND' },
  { id: 'bi', name: 'Burundi', aliases: 'BI', cur: 'BIF', has_free: true },
  { id: 'do', name: 'CH Dominica', aliases: 'Dominica, DO', cur: 'DOP' },
];

test('khớp sheet với thị trường theo tên, mã, mã tiền, tên khác; sheet lạ thì không khớp', () => {
  assert.equal(matchMarket('Việt Nam', MK), 'vn');
  assert.equal(matchMarket('DOMINICA', MK), 'do');
  assert.equal(matchMarket('Burundi', MK), 'bi');
  assert.equal(matchMarket('Cameroun', MK), null);
});

test('tiêu đề "trung bình (Bản địa/USD)" không bị nhầm thành giá bán', () => {
  const h = findHeader([['Ngày', 'Tháng', 'Năm', 'Tỷ giá mua vào (Bản địa/USD)', 'Tỷ giá bán ra (Bản địa/USD)', 'Tỷ giá trung bình (Bản địa/USD)', 'Tỷ giá thị trường tự do']]);
  assert.deepEqual(h?.c, { day: 0, month: 1, year: 2, buy: 3, sell: 4, mid: 5, free: 6 });
});

test('dòng dạng dài: bỏ thứ Bảy, Chủ nhật chép lại số thứ Sáu; giữ khi số khác; giá tự do riêng', () => {
  const rows = [
    ['Ngày', 'Tháng', 'Năm', 'Tỷ giá mua vào (Bản địa/USD)', 'Tỷ giá bán ra (Bản địa/USD)', 'Tỷ giá trung bình (Bản địa/USD)', 'Tỷ giá thị trường tự do'],
    [4, 12, 2026, 2900, 2960, 2930, 4500], // thứ Sáu
    [5, 12, 2026, 2900, 2960, 2930, 4500], // thứ Bảy, giống thứ Sáu: bỏ
    [6, 12, 2026, 2905, 2965, 2935, 4500], // Chủ nhật, số khác: giữ niêm yết, bỏ tự do
    [7, 12, 2026, 2910, 2970, 2940, ''],
    [8, 12, 2030, 1, 1, 1, ''], // tương lai: bỏ
  ];
  const p = sheetRows('Burundi', rows, 'bi', true, { today: '2026-12-16' });
  assert.deepEqual(p.rows.map(r => r[1] + r[2]), ['listed2026-12-04', 'free2026-12-04', 'listed2026-12-06', 'listed2026-12-07']);
  assert.equal(p.weekendSkipped, 3);
  assert.deepEqual([p.from, p.to, p.free], ['2026-12-04', '2026-12-07', 1]);
  assert.deepEqual(p.rows[0], ['bi', 'listed', '2026-12-04', 2900, 2960, 2930]);
});

test('mẫu nạp dạng dài của hệ thống vẫn đi đường cũ', () => {
  assert.equal(isLongTemplate([{ name: 'Dữ liệu', rows: [['Mã thị trường', 'Loại']] }]), true);
  assert.equal(isLongTemplate([{ name: 'Việt Nam', rows: [['Ngày', 'Tháng']] }]), false);
});
