// Kiểm thử đơn vị theo module: schema đầu vào (zod), quy tắc miền thuần, use case với cổng giả, bộ nghe sự kiện.
// Không cần CSDL: repository và cổng sang module khác là đối tượng giả trong bộ nhớ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Executor, Database } from '../../server/kernel/db/database.js';
import { EventBus, type DomainEvent } from '../../server/kernel/events/event-bus.js';
import { HttpError } from '../../server/kernel/http/errors.js';
import { parse } from '../../server/kernel/validation.js';
import {
  LoginInput, CreateUserInput, UpdateUserInput, AddHolidayInput, CreatePlanInput, ManualEntryInput, ParallelEntryInput,
  UpdateSourceInput, ImportHistoryInput, RunBotInput, AuditQuery, BotResultsQuery, idParam,
} from '../../shared/contracts/inputs.js';
import { listenForAudit } from '../../server/modules/audit/application/commands.js';
import type { AuditRepository } from '../../server/modules/audit/infrastructure/audit.repository.js';
import { jumpAlert } from '../../server/modules/alerts/domain/alert.js';
import { listenForAlerts } from '../../server/modules/alerts/application/listeners.js';
import type { AlertRepository } from '../../server/modules/alerts/infrastructure/alert.repository.js';
import { confirmQuestion, parallelCell } from '../../server/modules/manual-entry/domain/rules.js';
import { ManualEntryCommands } from '../../server/modules/manual-entry/application/commands.js';
import type { EditRepository } from '../../server/modules/manual-entry/infrastructure/edit.repository.js';
import type { ManualEntryDeps } from '../../server/modules/manual-entry/application/ports.js';
import { cleanLockVals, dailySeries, monthEnds } from '../../server/modules/forecast/domain/series.js';
import { mergeSourcePatch, botGaveUp, remindMissing } from '../../server/modules/sources/domain/schedule.js';
import { newsDue, tickStale } from '../../server/modules/scheduler/domain/policy.js';
import { SchedulerCommands, type SchedulerDeps } from '../../server/modules/scheduler/application/commands.js';
import { collectNews } from '../../server/modules/news/domain/news.js';
import { checkImportRows } from '../../server/modules/rates/domain/import-rows.js';
import { DEFAULT_THR, mergeSettings } from '../../server/modules/settings/domain/defaults.js';
import type { Market } from '../../shared/contracts/catalog.js';
import type { CurrentUser } from '../../server/kernel/http/router.js';

const ex: Executor = { query: async () => [] };
const msg = (f: () => unknown) => { try { f(); } catch (e) { return (e as HttpError).message; } return null; };
const user: CurrentUser = { id: 7, email: 'cv@x.vn', name: 'Chuyên viên', unit: 'P.ĐTTC', role: 'cv', must_change: false, active: true, token_hash: 'h' };

/* ---------- Đầu vào API (zod): câu báo giữ nguyên văn ---------- */
test('zod: đăng nhập, người dùng', () => {
  assert.equal(msg(() => parse(LoginInput, { email: ' ' })), 'Nhập email và mật khẩu');
  assert.deepEqual(parse(LoginInput, { email: ' A@B.VN ', password: 'x' }), { email: 'a@b.vn', password: 'x' });
  assert.equal(msg(() => parse(CreateUserInput, { email: 'sai' })), 'Email không hợp lệ');
  assert.equal(msg(() => parse(CreateUserInput, { email: 'a@b.vn' })), 'Cần họ tên');
  assert.equal(msg(() => parse(CreateUserInput, { email: 'a@b.vn', name: 'A', role: 'boss' })), 'Vai trò không hợp lệ');
  const u = parse(UpdateUserInput, { name: '  ', active: 0 });
  assert.equal(u.role, undefined, 'không gửi vai trò thì giữ nguyên');
  assert.equal(u.active, false);
  assert.equal(u.name, '', 'tên rỗng: use case giữ tên cũ');
  assert.equal(msg(() => parse(idParam, 'abc')), 'Mã không hợp lệ');
});

test('zod: ngày nghỉ, kế hoạch (thứ tự lỗi như trước)', () => {
  assert.equal(msg(() => parse(AddHolidayInput, { markets: [] })), 'Chọn ít nhất một thị trường');
  assert.equal(msg(() => parse(AddHolidayInput, { markets: ['vn'] })), 'Cần ghi chú ngày nghỉ');
  assert.equal(msg(() => parse(AddHolidayInput, { markets: ['vn'], note: 'Tết', repeat: true, md: '1-1' })), 'Ngày lặp lại dạng MM-DD');
  assert.deepEqual(parse(AddHolidayInput, { markets: ['vn'], note: ' Tết ', d: '2027-01-01' }), { markets: ['vn'], note: 'Tết', md: null, d: '2027-01-01' });
  const vals = Array(12).fill(25000);
  assert.equal(msg(() => parse(CreatePlanInput, { year: 'x' })), 'Năm không hợp lệ');
  assert.equal(msg(() => parse(CreatePlanInput, { year: 2027, eff: '2030-01-01' })), 'Ngày hiệu lực không hợp lệ');
  assert.equal(msg(() => parse(CreatePlanInput, { year: 2027, eff: '2027-01-01', vals: [1] })), 'Cần đủ 12 tháng');
  assert.equal(msg(() => parse(CreatePlanInput, { year: 2027, eff: '2027-01-01', vals: [...vals.slice(1), -1] })), 'Tháng 12 phải là số dương');
  assert.equal(msg(() => parse(CreatePlanInput, { year: 2027, eff: '2027-01-01', vals, note: 'ab' })), 'Cần ghi lý do để lưu vết');
  assert.equal(parse(CreatePlanInput, { market: 'vn', year: '2027', eff: '2027-01-01', vals, note: 'Kế hoạch năm', draft: 1 }).draft, true);
});

test('zod: nhập tay, chạy song song, nạp lịch sử', () => {
  assert.equal(msg(() => parse(ManualEntryInput, { d: '15/12/2026', reason: 'abc' })), 'Ngày không hợp lệ');
  assert.equal(msg(() => parse(ManualEntryInput, { reason: 'ab' })), 'Cần ghi nguồn lấy số và lý do');
  assert.equal(msg(() => parse(ManualEntryInput, { reason: 'VCB', buy: 0, sell: 1 })), 'Giá mua phải là số dương');
  assert.equal(msg(() => parse(ManualEntryInput, { reason: 'VCB', buy: 2, sell: 1 })), 'Giá bán không được thấp hơn giá mua');
  const free = parse(ManualEntryInput, { kind: 'free', value: '22500', reason: 'Chợ' });
  assert.deepEqual([free.kind, free.buy, free.sell, free.d, free.confirm], ['free', 22500, 22500, undefined, false]);
  assert.equal(msg(() => parse(ParallelEntryInput, { d: 'x' })), 'Ngày không hợp lệ');
  assert.equal(msg(() => parse(ImportHistoryInput, {})), 'File không có dòng dữ liệu');
  assert.equal(parse(ImportHistoryInput, { rows: [['vn']] }).source, 'Nạp dữ liệu lịch sử');
});

test('zod: cấu hình nguồn, chạy bot, tham số truy vấn', () => {
  assert.equal(msg(() => parse(UpdateSourceInput, { run_at: '7h' })), 'Giờ chạy dạng HH:MM');
  assert.equal(msg(() => parse(UpdateSourceInput, { run_at2: '25:00' })), 'Giờ chạy lần 2 dạng HH:MM');
  assert.equal(msg(() => parse(UpdateSourceInput, { retry: 11 })), 'Số lần thử lại phải là số nguyên từ 0 đến 10');
  const p = parse(UpdateSourceInput, { run_at2: '', lvl: 'khác' });
  assert.equal(p.run_at2, null, 'chuỗi rỗng: bỏ lần chạy 2');
  assert.equal(p.lvl, undefined, 'mức không hợp lệ: giữ nguyên');
  assert.equal(parse(UpdateSourceInput, {}).run_at2, undefined, 'không gửi: giữ nguyên');
  assert.deepEqual(parse(RunBotInput, { sourceId: 5 }), { kind: 'rates', sourceId: '5' });
  assert.deepEqual(parse(BotResultsQuery, { days: '99' }), { days: 30, source: null });
  const q = parse(AuditQuery, { size: '0', page: 'x', from: '2026-12-01', to: 'sai' });
  assert.deepEqual([q.size, q.page, q.from, q.to], [20, 1, '2026-12-01', undefined]);
});

/* ---------- Nhật ký nghe sự kiện ---------- */
test('nhật ký: ghi mọi sự kiện có audit, cùng Executor của bên phát; nhiều dòng nếu audit là mảng', async () => {
  const rows: [string, Executor | undefined][] = [];
  const repo = { insert: async (e: { action: string }, x?: Executor) => { rows.push([e.action, x]); } } as unknown as AuditRepository;
  const bus = new EventBus<DomainEvent & { type: 'A' | 'B' | 'C' }>();
  listenForAudit(bus, repo);
  await bus.publish({ type: 'A', audit: { actor: null, type: 'Đăng nhập', action: 'một' } }, ex);
  await bus.publish({ type: 'B', audit: [{ actor: null, type: 'Người dùng', action: 'hai' }, { actor: null, type: 'Người dùng', action: 'ba' }] }, ex);
  await bus.publish({ type: 'C' }, ex);
  assert.deepEqual(rows.map(r => r[0]), ['một', 'hai', 'ba']);
  assert.ok(rows.every(r => r[1] === ex));
});

/* ---------- Cảnh báo ---------- */
test('cảnh báo: biến động lớn mở cảnh báo, dưới ngưỡng thì không', () => {
  const e = { key: { market_id: 'la', kind: 'listed' as const, d: '2026-12-15' }, quote: { mid: 103 }, prev: { mid: 100 }, marketName: 'Lào', sourceName: 'BCEL' };
  const a = jumpAlert(e, 2)!;
  assert.equal(a.kind, 'jump');
  assert.equal(a.title, 'Lào tăng 3,00% so với ngày trước (tỷ giá niêm yết)');
  assert.equal(jumpAlert(e, 5), null);
  assert.equal(jumpAlert({ ...e, prev: null }, 1), null);
});

test('cảnh báo: nghe RateRecorded, RateManuallyEdited, RateMissing; đọc ngưỡng qua Executor của giao dịch', async () => {
  const calls: string[] = [];
  const repo = {
    open: async (a: { kind: string; title: string }, x: Executor) => { assert.equal(x, ex); calls.push('open:' + a.kind); },
    closeFor: async (_m: string, kinds: string[], _d: string, note: string, _by: number | null, x: Executor) => { assert.equal(x, ex); calls.push(`close:${kinds}:${note}`); },
  } as unknown as AlertRepository;
  const bus = new EventBus<any>();
  listenForAlerts(bus, repo, async x => { assert.equal(x, ex); return { ...DEFAULT_THR, day: 1 }; });
  const key = { market_id: 'vn', kind: 'listed', d: '2026-12-15' };
  await bus.publish({ type: 'RateRecorded', key, quote: { buy: 1, sell: 1, mid: 110 }, prev: { mid: 100, d: '2026-12-14' }, marketName: 'VN', sourceName: 'VCB', shown: true }, ex);
  // Số bot không lên bảng điện (dòng nhập tay chưa có số mới): không xét biến động
  await bus.publish({ type: 'RateRecorded', key, quote: { buy: 1, sell: 1, mid: 150 }, prev: { mid: 100, d: '2026-12-14' }, marketName: 'VN', sourceName: 'VCB', shown: false }, ex);
  await bus.publish({ type: 'RateManuallyEdited', key: { ...key, kind: 'free' }, quote: { buy: 1, sell: 1, mid: 1 }, old: null, userId: 7, audit: { actor: null, type: 'Sửa số liệu', action: 'x' } }, ex);
  await bus.publish(botGaveUp({ market_id: 'do', kind: 'listed', market_name: 'CH Dominica', name: 'BCRD' }, '2026-12-15', 3), ex);
  assert.deepEqual(calls, ['close:missing,free_missing:Bot đã lấy được số', 'open:jump', 'close:missing,free_missing:Bot đã lấy được số', 'close:free_missing:Đã nhập tay', 'open:missing']);
});

/* ---------- Nhập tay ---------- */
test('nhập tay: quy tắc xác nhận khi lệch lớn, ô đối chiếu chạy song song', () => {
  assert.equal(confirmQuestion(130, 100), 'Số mới lệch 30,0% so với ngày có số liền trước. Kiểm tra lại, nếu đúng thì xác nhận để lưu.');
  assert.equal(confirmQuestion(110, 100), null);
  assert.equal(confirmQuestion(110, null), null);
  assert.deepEqual(parallelCell(false, 1, 1, 0.1), { s: 'off' });
  assert.deepEqual(parallelCell(true, undefined, 100, 0.1), { s: 'm', bot: null, man: 100 });
  assert.equal(parallelCell(true, 100.05, 100, 0.1).s, 'k');
  assert.equal(parallelCell(true, 101, 100, 0.1).s, 'x');
});

function manualFixture(prevMid: number | null) {
  const log: string[] = [];
  const market: Market = { id: 'vn', ord: 1, name: 'Việt Nam', cur: 'VND', dec: 0, tz: 'Asia/Ho_Chi_Minh', i: 0, pi: 0, intra: true, has_free: false } as unknown as Market;
  const db = { kind: 'pglite', query: ex.query, exec: async () => {}, end: async () => {}, tx: async (fn: (t: Executor) => Promise<unknown>) => { log.push('tx'); return fn(ex); } } as unknown as Database;
  const deps = {
    db,
    events: { publish: async (e: { type: string; audit?: { action: string } }, x: Executor) => { assert.equal(x, ex); log.push(`${e.type}:${e.audit?.action}`); } },
    market: async (id: unknown) => (id === 'vn' ? market : null),
    rates: {
      writeManual: async () => { log.push('write'); return null; },
      previous: async () => (prevMid == null ? null : { mid: prevMid }),
      autoListedSince: async () => [],
    },
  } as unknown as ManualEntryDeps;
  const repo = { insert: async () => { log.push('edit'); } } as unknown as EditRepository;
  return { cmd: new ManualEntryCommands(repo, deps), log };
}

test('nhập tay: lệch lớn chưa xác nhận thì 409; xác nhận thì ghi số, vết sửa và phát sự kiện trong một giao dịch', async () => {
  const input = { market: 'vn', kind: 'listed' as const, d: '2026-12-01', reason: 'Theo VCB', buy: 130, sell: 132, value: undefined, confirm: false };
  const f = manualFixture(100);
  await assert.rejects(f.cmd.manual(user, input, null), (e: HttpError) => e.status === 409 && e.extra?.confirm === true);
  assert.deepEqual(f.log, []);
  const g = manualFixture(100);
  assert.deepEqual(await g.cmd.manual(user, { ...input, confirm: true }, null), { ok: true, d: '2026-12-01' });
  assert.deepEqual(g.log, ['tx', 'write', 'edit', 'RateManuallyEdited:Nhập tay tỷ giá niêm yết Việt Nam ngày 01/12/2026']);
  await assert.rejects(manualFixture(null).cmd.manual(user, { ...input, d: '2999-01-01' }, null), /tương lai/);
  await assert.rejects(manualFixture(null).cmd.manual(user, { ...input, market: 'xx' }, null), /Không có thị trường này/);
});

/* ---------- Dự báo ---------- */
test('dự báo: chuỗi theo phiên lấp ngày nghỉ, số cuối tháng, làm sạch số chốt tay', () => {
  // Thứ Sáu 11/12/2026 có số, thứ Hai 14/12 chưa có: lấy số gần nhất trước đó; bỏ thứ Bảy, Chủ nhật
  const s = dailySeries([{ d: '2026-12-11', mid: 10 }], '2026-12-14');
  assert.deepEqual(s.vals, [10, 10]);
  assert.deepEqual(monthEnds([{ t: new Date(2027, 0, 29).getTime(), ens: 5, kinds: ['month'] }, { t: 0, ens: 1, kinds: ['week'] }]), { '2027-01': 5 });
  assert.deepEqual(cleanLockVals({ vn: { '2027-01': '26000', '2027-1': 1, '2027-02': -1 }, xx: { '2027-01': 1 }, la: 'x' }, new Set(['vn', 'la'])), { vn: { '2027-01': 26000 } });
});

/* ---------- Nguồn, lịch chạy, tin tức, nạp lịch sử ---------- */
test('nguồn: gộp cấu hình gửi lên với cấu hình hiện có; cảnh báo nhắc nhập tay', () => {
  const s = { name: 'VCB', lvl: 'API', rule: null, run_at: '08:30', run_at2: '15:45', lag: 0, retry: 3, gap: 10, fallback: '', enabled: true };
  assert.deepEqual(mergeSourcePatch(s, {}), { ...s, deadline: '17:30', opts: {} });
  const v = mergeSourcePatch(s, { name: '', run_at2: null, enabled: false, retry: 0 });
  assert.deepEqual([v.name, v.run_at2, v.enabled, v.retry], ['VCB', null, false, 0]);
  const r = remindMissing({ market_id: 'mm', kind: 'free', market_name: 'Myanmar', name: 'Nhập tay' }, '2026-12-15', '16:00');
  assert.deepEqual([r.type, r.level, r.action, r.detail], ['RateMissing', 'warning', 'Nhập tay', 'Đến giờ nhắc 16:00 vẫn chưa nhập.']);
});

test('lịch chạy: đến hạn bot tin tức, chạy bù; "Chạy ngay" phát BotRunRequested kèm nhật ký', async () => {
  assert.equal(newsDue(29.6, 30), true);
  assert.equal(newsDue(29, 30), false);
  assert.equal(tickStale(44, 30), false);
  assert.equal(tickStale(45, 30), true);
  const published: string[] = [];
  const deps = {
    db: ex, lock: { run: async (_k: string, _m: number, fn: () => Promise<unknown>) => fn() },
    events: { publish: async (e: { type: string; audit: { action: string } }) => { published.push(`${e.type}:${e.audit.action}`); } },
    settings: async () => mergeSettings({}),
    runRates: async () => ({ ok: 2, bad: 1 }), runNews: async () => ({ found: 3 }),
    sourceExists: async (id: string) => id === 'vn',
  } as unknown as SchedulerDeps;
  const c = new SchedulerCommands(deps);
  await c.runNow(user, { kind: 'rates', sourceId: 'vn' }, null);
  await c.runNow(user, { kind: 'news', sourceId: null }, null);
  await assert.rejects(c.runNow(user, { kind: 'rates', sourceId: 'zz' }, null), (e: HttpError) => e.status === 404);
  assert.deepEqual(published, ['BotRunRequested:Chạy ngay nguồn vn', 'BotRunRequested:Chạy ngay bot tin tức']);
});

test('tin tức: chỉ giữ tin đủ địa chỉ, tiêu đề, thị trường; tóm tắt từng nguồn', () => {
  const r = collectNews({
    gdelt: { status: 'ok', raw: 5, url: 'g', items: [{ m: 'vn', title: 'A', url: 'u1' }, { m: '', title: 'B', url: 'u2' }] },
    cb: [{ id: 'la', name: 'BOL', status: 'ok', rss: true, url: 'b', items: [{ m: 'la', title: 'C', url: 'u3' }] }, { id: 'mm', name: 'CBM', status: 'blocked', reason: '403', url: 'c' }],
  });
  assert.deepEqual(r.items.map(i => `${i.source}:${i.title}`), ['GDELT:A', 'BOL:C']);
  assert.deepEqual(r.outcomes.map(o => `${o.id}:${o.status}:${o.note}`), ['gdelt:ok:5 bài khớp từ khoá, 2 bài gắn được thị trường', 'cb-la:ok:Có RSS, 1 tin', 'cb-mm:blocked:null']);
});

test('nạp lịch sử: báo số dòng và lý do lỗi, tính trung bình khi thiếu', () => {
  const markets = new Map<string, Market>([['vn', { id: 'vn', tz: 'Asia/Ho_Chi_Minh', has_free: false } as Market]]);
  const { errors, good } = checkImportRows([
    ['VN', 'listed', '2026-12-01', 100, 102, ''],
    ['xx', 'listed', '2026-12-01', 1, 1, 1],
    ['vn', 'free', '2026-12-01', 1, 1, 1],
    ['vn', 'listed', '01/12/2026', 1, 1, 1],
    ['vn', 'listed', '2999-01-01', 1, 1, 1],
    ['vn', 'listed', '2026-12-02', -1, 1, ''],
  ], markets, () => '2026-12-15');
  assert.deepEqual(good, [['vn', 'listed', '2026-12-01', 100, 102, 101]]);
  assert.deepEqual(errors.map(e => `${e.line}:${e.error}`), ['3:Mã thị trường không đúng', '4:Thị trường này không theo dõi giá tự do', '5:Ngày không đúng dạng YYYY-MM-DD', '6:Ngày trong tương lai', '7:Số không hợp lệ']);
});
