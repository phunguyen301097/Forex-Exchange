// Kiểm thử đơn vị cho quy tắc miền và use case, chạy với cổng giả (không cần CSDL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botDecision, deviation, windows, groupRates } from '../../server/modules/rates/domain/rate.js';
import { RateCommands } from '../../server/modules/rates/application/rate-commands.js';
import { listenForTicks } from '../../server/modules/rates/application/listeners.js';
import type { RateRepository } from '../../server/modules/rates/infrastructure/rate.repository.js';
import { RatesBot } from '../../server/modules/sources/application/rates-bot.js';
import type { SourceRepository } from '../../server/modules/sources/infrastructure/source.repository.js';
import { applyParamsPatch, applyThresholdsPatch } from '../../server/modules/settings/domain/policies.js';
import { DEFAULT_PARAMS, DEFAULT_THR, mergeSettings } from '../../server/modules/settings/domain/defaults.js';
import { EventBus } from '../../server/kernel/events/event-bus.js';
import { splitSql } from '../../server/kernel/db/migrator.js';
import { HttpError } from '../../server/kernel/http/errors.js';
import { Router, route } from '../../server/kernel/http/router.js';
import { can } from '../../shared/contracts/auth.js';
import type { RateEvent } from '../../server/modules/rates/domain/events.js';
import type { SourceEvent } from '../../server/modules/sources/domain/events.js';
import type { Database, Executor } from '../../server/kernel/db/database.js';

const noDb: Executor = { query: async () => [] };
/** CSDL giả: giao dịch chạy thẳng hàm với Executor giả, lỗi trong giao dịch thì ném ra (như huỷ giao dịch). */
const fakeDb = (): Database & { txs: number } => {
  const d = { kind: 'pglite' as const, txs: 0, query: noDb.query, exec: async () => {}, end: async () => {},
    tx: async <T>(fn: (t: Executor) => Promise<T>) => { d.txs++; return fn(noDb); } };
  return d;
};

test('quy tắc số mới nhất thắng: bot ghi số bot, không đè số lịch sử, thay số nhập tay khi nguồn có số mới', () => {
  const read = (mid: number, srcTime: string | null = null, d = '2026-12-16') => ({ d, mid, srcTime });
  const manual = (bot_mid: number | null, manualAt = { d: '2026-12-16', hm: '10:00' }) => ({ flag: 'manual' as const, mid: 25350, bot_mid, bot_src_time: null, manualAt });
  assert.equal(botDecision(null, read(25300)), 'write');
  assert.equal(botDecision({ flag: 'auto', mid: 25300, bot_mid: 25300, bot_src_time: null }, read(25310)), 'write');
  assert.equal(botDecision({ flag: 'history', mid: 25300, bot_mid: null, bot_src_time: null }, read(25310)), 'keep');
  // Nguồn không có giờ công bố: so với số bot đọc trước lúc nhập tay
  assert.equal(botDecision(manual(25300), read(25310)), 'replaceManual', 'nguồn đã đổi số');
  assert.equal(botDecision(manual(25300), read(25300)), 'keep', 'đúng số cũ chuyên viên vừa sửa');
  assert.equal(botDecision(manual(null), read(25300)), 'replaceManual', 'bot chưa đọc được lần nào: số đầu tiên là số mới');
  // Nguồn có giờ công bố: so với lúc nhập tay theo giờ nguồn
  assert.equal(botDecision(manual(25300), read(25300, '10:45')), 'replaceManual', 'công bố sau lúc nhập, dù trùng số');
  assert.equal(botDecision(manual(null), read(25310, '08:30')), 'keep', 'công bố trước lúc nhập');
  assert.equal(botDecision(manual(25300, { d: '2026-12-17', hm: '08:00' }), read(25310, '16:00', '2026-12-16')), 'keep', 'nhập bù ngày hôm sau');
  assert.equal(botDecision(manual(25300), read(25310, 'không rõ')), 'replaceManual', 'giờ không đúng dạng thì so số');
});

test('quy tắc: độ lệch, khoảng dữ liệu tải ban đầu, gom số theo thị trường', () => {
  assert.ok(Math.abs(deviation(120, 100) - 0.2) < 1e-12);
  assert.deepEqual(windows({ historyYears: 10, bootYears: 2 }, '2026-12-15'), { start: '2017-01-01', bootFrom: '2025-01-01' });
  assert.deepEqual(windows({ historyYears: 3, bootYears: 9 }, '2026-12-15'), { start: '2024-01-01', bootFrom: '2024-01-01' });
  const g = groupRates([{ market_id: 'vn', kind: 'listed', d: '2026-12-15', buy: 1, sell: 3, mid: 2, flag: 'auto', source: 'VCB' }]);
  assert.deepEqual(g.vn.listed[0], ['2026-12-15', 1, 3, 2, 'auto', 'VCB']);
  assert.deepEqual(g.vn.free, []);
});

/** Kho số giả trong bộ nhớ, đủ cho RateCommands.recordBotReading (giữ đúng điều kiện where của upsertAuto). */
type FakeRow = { flag: string; buy: number; sell: number; mid: number; bot_mid: number | null; bot_src_time: string | null; stamp: string; at_ms: number };
function fakeRates(initial: Partial<FakeRow> & { flag: string } | null) {
  let seq = 0;
  const stamp = () => `t${++seq}`;
  const store = { row: initial ? { buy: 10, sell: 12, mid: 11, bot_mid: null, bot_src_time: null, stamp: stamp(), at_ms: Date.parse('2026-12-16T03:00:00Z'), ...initial } as FakeRow : null, ticks: [] as number[], upserts: 0 };
  const repo = {
    current: async () => (store.row ? { ...store.row } : null),
    upsertAuto: async (_k: unknown, q: { buy: number; sell: number; mid: number }, _s: string, srcTime: string | null, _ex: unknown, replaceManualAt: string | null) => {
      const r = store.row;
      if (r && !(r.flag === 'auto' || (r.flag === 'manual' && r.stamp === replaceManualAt))) return false;
      store.upserts++; store.row = { flag: 'auto', ...q, bot_mid: q.mid, bot_src_time: srcTime, stamp: stamp(), at_ms: Date.now() }; return true;
    },
    noteBotReading: async (_k: unknown, q: { mid: number }, srcTime: string | null) => { if (store.row?.flag === 'manual') Object.assign(store.row, { bot_mid: q.mid, bot_src_time: srcTime }); },
    upsertManual: async (_ex: unknown, _k: unknown, q: { buy: number; sell: number; mid: number }) => { store.row = { ...(store.row || { bot_mid: null, bot_src_time: null }), flag: 'manual', ...q, stamp: stamp(), at_ms: Date.parse('2026-12-16T03:00:00Z') } as FakeRow; },
    lastTickMid: async () => (store.ticks.length ? { mid: store.ticks.at(-1)! } : null),
    insertTick: async (_k: unknown, q: { mid: number }) => { store.ticks.push(q.mid); },
    previous: async () => ({ mid: 100, d: '2026-12-14' }),
  } as unknown as RateRepository;
  return { store, repo };
}
const vnSrc = { market_id: 'vn', kind: 'listed' as const, tz: 'Asia/Ho_Chi_Minh', name: 'Vietcombank', market_name: 'Việt Nam' };

test('use case ghi số bot: số nhập tay giữ nguyên khi nguồn chưa có số mới; vẫn nhớ số bot đọc; RateRecorded phát trong giao dịch', async () => {
  const { store, repo } = fakeRates({ flag: 'manual', bot_mid: 131 });
  const events = new EventBus<RateEvent>();
  const seen: string[] = [];
  events.on('RateRecorded', async e => { seen.push(`${e.key.market_id}:${e.quote.mid}:${e.prev?.mid}:${e.shown}:${!!e.audit}`); });
  const db = fakeDb();
  const d = await new RateCommands(repo, events, db).recordBotReading(
    { market_id: 'ht', kind: 'listed', tz: 'America/Port-au-Prince', name: 'Unibank', market_name: 'Haiti' },
    { buy: 130, sell: 132, srcDate: '2026-12-15' });
  assert.equal(d, '2026-12-15');
  assert.equal(store.upserts, 0);
  assert.equal(store.row!.flag, 'manual');
  assert.deepEqual(seen, ['ht:131:100:false:false']);
  assert.equal(db.txs, 1);
});

test('kịch bản tự động → nhập tay → tự động cùng ngày: số mới của nguồn thay số nhập tay; nến và nhật ký khớp bảng điện', async () => {
  const { store, repo } = fakeRates(null);
  const bus = new EventBus<RateEvent>();
  listenForTicks(bus, repo);
  const audits: string[] = [];
  bus.on('RateRecorded', async e => { if (e.audit) audits.push(e.audit.action); });
  const cmd = new RateCommands(repo, bus, fakeDb());
  await cmd.recordBotReading(vnSrc, { buy: 25290, sell: 25310, srcDate: '2026-12-16' });              // 9:00 bot 25.300
  await repo.upsertManual(noDb, { market_id: 'vn', kind: 'listed', d: '2026-12-16' }, { buy: 25340, sell: 25360, mid: 25350 }, 1);
  await repo.insertTick({ market_id: 'vn', kind: 'listed', d: '2026-12-16' }, { buy: 25340, sell: 25360, mid: 25350 });  // 10:00 nhập tay (module nhập tay ghi nến)
  await cmd.recordBotReading(vnSrc, { buy: 25290, sell: 25310, srcDate: '2026-12-16' });              // bot đọc lại đúng số cũ: giữ số nhập tay
  assert.equal(store.row!.flag, 'manual');
  assert.equal(store.row!.mid, 25350);
  await cmd.recordBotReading(vnSrc, { buy: 25300, sell: 25320, srcDate: '2026-12-16' });              // 11:00 nguồn ra 25.310: thay
  assert.equal(store.row!.flag, 'auto');
  assert.equal(store.row!.mid, 25310);
  assert.deepEqual(store.ticks, [25300, 25350, 25310]);
  assert.equal(audits.length, 1);
  assert.match(audits[0], /Bot thay số nhập tay tỷ giá niêm yết Việt Nam ngày 16\/12\/2026/);
});

test('ghi số bot: chuyên viên nhập lại đúng lúc bot đang ghi thì số nhập tay mới thắng (điều kiện where)', async () => {
  const { store, repo } = fakeRates({ flag: 'manual', bot_mid: 1 });
  const realCurrent = repo.current.bind(repo);
  (repo as any).current = async (...a: unknown[]) => { const r = await (realCurrent as any)(...a); store.row!.stamp = 'người vừa nhập lại'; return r; };
  const bus = new EventBus<RateEvent>();
  let shown: boolean | null = null;
  bus.on('RateRecorded', async e => { shown = e.shown; });
  await new RateCommands(repo, bus, fakeDb()).recordBotReading(vnSrc, { buy: 5, sell: 7, srcDate: '2026-12-16' });
  assert.equal(store.row!.flag, 'manual');
  assert.equal(shown, false);
});

test('use case ghi số bot: bộ nghe lỗi thì cả giao dịch lỗi (không có số lưu mà cảnh báo chưa cập nhật)', async () => {
  const { repo } = fakeRates(null);
  const events = new EventBus<RateEvent>();
  events.on('RateRecorded', async () => { throw new Error('cảnh báo lỗi'); });
  await assert.rejects(new RateCommands(repo, events, fakeDb()).recordBotReading(vnSrc, { buy: 1, sell: 1 }), /cảnh báo lỗi/);
});

test('use case ghi số bot: chưa có số thì ghi; nến trong ngày (nghe RateRecorded) chỉ thêm khi số đổi', async () => {
  const { store, repo } = fakeRates(null);
  const bus = new EventBus<RateEvent>();
  listenForTicks(bus, repo);
  const cmd = new RateCommands(repo, bus, fakeDb());
  await cmd.recordBotReading(vnSrc, { buy: 100, sell: 102 });
  await cmd.recordBotReading(vnSrc, { buy: 100, sell: 102 });
  await cmd.recordBotReading(vnSrc, { buy: 101, sell: 103 });
  assert.equal(store.row!.flag, 'auto');
  assert.equal(store.row!.mid, 102);
  assert.deepEqual(store.ticks, [101, 102]);
});

/** Nguồn và kho kết quả giả cho RatesBot. */
function fakeBot(opts: { flag: string | null; failures: number }) {
  const calls = { read: 0, record: 0, alerts: [] as string[], results: [] as string[] };
  const src = { id: 'do', market_id: 'do', kind: 'listed', name: 'Banco Central RD', reader: 'bcrd', run_at: '17:00', retry: 2, gap: 10, enabled: true,
    market_name: 'CH Dominica', tz: 'America/Santo_Domingo', cur: 'DOP', dec: 2, intra: false };
  const repo = {
    listWithMarket: async () => [src],
    startRun: async () => 1,
    finishRun: async () => {},
    insertResult: async (_id: number, sid: string, r: { status: string }) => { calls.results.push(`${sid}:${r.status}`); },
    minutesSinceLastTry: async () => null,
    recentFailures: async () => Array.from({ length: opts.failures }, () => ({ at: new Date().toISOString() })),
  } as unknown as SourceRepository;
  const bot = new RatesBot(repo, {
    settings: async () => mergeSettings({}),
    holidays: async () => [],
    hasRate: async () => false,
    currentFlag: async () => opts.flag,
    record: async () => { calls.record++; return '2026-12-15'; },
    hold: async () => false,
    events: { publish: async (e: SourceEvent) => { if (e.type === 'RateMissing') calls.alerts.push(e.title); } },
    db: noDb,
  });
  return { bot, calls };
}

test('use case bot tỷ giá: đọc được thì lưu; hết lượt thử thì mở cảnh báo thiếu số', async () => {
  const ok = fakeBot({ flag: null, failures: 0 });
  const r1 = await ok.bot.run({ force: true, read: async () => ({ status: 'ok', buy: 60, sell: 61 }) });
  assert.equal(r1.ok, 1);
  assert.equal(ok.calls.record, 1);
  assert.deepEqual(ok.calls.results, ['do:ok']);

  const bad = fakeBot({ flag: null, failures: 2 });
  const r2 = await bad.bot.run({ force: true, read: async () => ({ status: 'blocked', reason: 'chặn', buy: 0, sell: 0 }) });
  assert.equal(r2.bad, 1);
  assert.equal(bad.calls.record, 0);
  assert.deepEqual(bad.calls.alerts, ['Chưa có tỷ giá niêm yết CH Dominica hôm nay']);
});

test('use case bot tỷ giá: chưa tới giờ chạy, hoặc đã có số nhập tay, thì không đọc', async () => {
  const early = fakeBot({ flag: null, failures: 0 });
  // 05:00 giờ Santo Domingo, trước giờ chạy 17:00 (một ngày làm việc)
  await early.bot.run({ now: new Date('2026-12-15T09:00:00Z'), read: async () => { early.calls.read++; return { status: 'ok', buy: 1, sell: 1 }; } });
  assert.equal(early.calls.read, 0);
  const manual = fakeBot({ flag: 'manual', failures: 0 });
  await manual.bot.run({ now: new Date('2026-12-15T22:00:00Z'), read: async () => { manual.calls.read++; return { status: 'ok', buy: 1, sell: 1 }; } });
  assert.equal(manual.calls.read, 0);
});

test('chính sách tham số: kiểm tra phạm vi, khoá không gửi thì giữ nguyên', () => {
  assert.throws(() => applyParamsPatch(DEFAULT_PARAMS, { sessions: ['25:00'] }), (e: HttpError) => e.status === 400 && /HH:MM/.test(e.message));
  assert.throws(() => applyParamsPatch(DEFAULT_PARAMS, { bot: { tickMinutes: 1 } }), /Chu kỳ bot phải là số nguyên từ 5 đến 120/);
  const p = applyParamsPatch(DEFAULT_PARAMS, { sessions: ['15:30', '10:00', '10:00'], forecast: { yearsAhead: 2, chartYearsDefault: 5 } });
  assert.deepEqual(p.sessions, ['10:00', '15:30']);
  assert.equal(p.forecast.chartYearsDefault, 2);
  assert.deepEqual(p.news, DEFAULT_PARAMS.news);
  const t = applyThresholdsPatch(DEFAULT_THR, { ch: ['app', 'fax'], day: 3 }, []);
  assert.deepEqual(t.ch, ['app']);
  assert.equal(t.day, 3);
});

test('bus sự kiện: bộ xử lý chạy tuần tự theo thứ tự đăng ký, cùng Executor', async () => {
  const bus = new EventBus<RateEvent>();
  const order: string[] = [];
  const ex: Executor = { query: async () => [] };
  bus.on('RateManuallyEdited', async (_e, x) => { assert.equal(x, ex); await new Promise(r => setTimeout(r, 5)); order.push('a'); });
  bus.on('RateManuallyEdited', async () => { order.push('b'); });
  await bus.publish({ type: 'RateManuallyEdited', key: { market_id: 'vn', kind: 'listed', d: '2026-12-15' }, quote: { buy: 1, sell: 1, mid: 1 }, old: null, userId: 1,
    audit: { actor: { id: 1, name: 'A' }, type: 'Sửa số liệu', action: 'x' } }, ex);
  assert.deepEqual(order, ['a', 'b']);
});

test('migration: tách lệnh SQL, giữ nguyên khối $$', () => {
  const parts = splitSql(`-- chú thích\ncreate table a(x int);\ncreate function f() returns trigger as $$\nbegin\n  raise exception 'x';\nend;\n$$ language plpgsql;\n`);
  assert.equal(parts.length, 2);
  assert.ok(parts[1].includes("raise exception 'x';"));
});

test('định tuyến và phân quyền: 404, 405, tham số đường dẫn', () => {
  const r = new Router([route('GET', 'admin/users/:id', 'users', async () => null)]);
  assert.deepEqual(r.match('GET', 'admin/users/7').params, { id: '7' });
  assert.throws(() => r.match('POST', 'admin/users/7'), (e: HttpError) => e.status === 405);
  assert.throws(() => r.match('GET', 'khong-co'), (e: HttpError) => e.status === 404);
  assert.equal(can('viewer', 'view'), true);
  assert.equal(can('viewer', 'editRates'), false);
  assert.equal(can('cv', 'editRates'), true);
  assert.equal(can('cv', 'users'), false);
});

test('lịch bot: lần chạy thứ 2 chỉ đến hạn khi số là của bot, đã qua giờ và chưa thử từ giờ đó', async () => {
  const { secondRunDue } = await import('../../server/modules/sources/domain/schedule.js');
  const at = (h: number, m = 0) => h * 60 + m;
  assert.equal(secondRunDue('15:45', at(15, 0), 120, 'auto'), false, 'chưa tới giờ');
  assert.equal(secondRunDue('15:45', at(16, 0), 30, 'auto'), true, 'lượt thử gần nhất trước 15:45');
  assert.equal(secondRunDue('15:45', at(16, 0), 10, 'auto'), false, 'đã thử lúc 15:50');
  assert.equal(secondRunDue('15:45', at(16, 0), null, 'auto'), true);
  assert.equal(secondRunDue('15:45', at(16, 0), 30, 'manual'), false, 'không đọc lại số nhập tay');
  assert.equal(secondRunDue(null, at(16, 0), 30, 'auto'), false, 'nguồn không đặt lần 2');
});

test('bộ đọc BRH: lấy giá Unibank và ngày từ bảng giá các ngân hàng', async () => {
  const { parseBrhBanks } = await import('../../server/modules/sources/infrastructure/rate-readers.js');
  const html = `<h2>Taux affichés par les banques</h2><p>Taux du Jour : 15 Décembre 2026</p><table>
    <tr><th>Banques</th><th>Achat</th><th>Vente</th></tr>
    <tr><td>Sogebank</td><td>129.0000</td><td>132.5000</td></tr>
    <tr><td>Unibank</td><td>129.5000</td><td>132.0000</td></tr></table>`;
  const r = parseBrhBanks({ txt: html, http: 200 });
  assert.equal(r.buy, 129.5); assert.equal(r.sell, 132); assert.equal(r.date, '2026-12-15');
  assert.throws(() => parseBrhBanks({ txt: '<p>Sogebank 129.0000 132.5000</p>', http: 200 }), /Unibank/);
});
