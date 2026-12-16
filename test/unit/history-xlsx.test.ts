import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historySheets, sheetRowCount } from '../../src/core/lib/history-xlsx.js';
import { findHeader, sheetRows } from '../../src/features/admin/history/input-file.js';

const rates = {
  la: {
    listed: [['2026-12-04', 21000, 21100, 21050, 'auto', 'BCEL'], ['2026-12-07', 21010, 21110, 21060, 'auto', 'BCEL']],
    free: [['2026-12-05', null, null, 22000, 'manual', 'tay']],
  },
} as never;
const la = { id: 'la', name: 'Lào', cur: 'LAK', dec: 0, hasFree: true };

test('xuất lịch sử theo bố cục Input: đủ ngày, cuối tuần lấy số ngày trước', () => {
  const [s] = historySheets([la], rates, '2026-12-01', '2026-12-31');
  assert.equal(s.name, 'Lào');
  assert.equal(s.rows.length, 1 + 4); // 4, 5, 6, 7
  assert.deepEqual(s.rows[2].slice(0, 3), [5, 12, 2026]);
  assert.equal((s.rows[3][5] as { v: number }).v, 21050); // Chủ nhật 6/12 giữ số thứ Sáu
  assert.equal((s.rows[3][6] as { v: number }).v, 22000); // tự do giữ số 5/12
  assert.equal(sheetRowCount([s]), 4);
});

test('chỉ ngày có số khi tắt điền ngày, và lọc theo khoảng', () => {
  const [s] = historySheets([la], rates, '2026-12-05', '2026-12-31', false);
  assert.equal(s.rows.length, 1 + 2); // 5 (tự do) và 7
  assert.equal((s.rows[1][5] as { v: null }).v, null);
});

test('file xuất nạp lại được qua bộ đọc Input', () => {
  const [s] = historySheets([la], rates, '2026-12-01', '2026-12-31');
  const raw = s.rows.map(r => r.map(c => (c && typeof c === 'object' ? c.v : c)));
  assert.ok(findHeader(raw as never));
  const plan = sheetRows('Lào', raw as never, 'la', true, { today: '2026-12-16' });
  assert.ok(plan.rows.length >= 2);
});
