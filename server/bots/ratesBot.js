// Bot tỷ giá: đến giờ chạy của từng nguồn thì đọc số, lưu vào cơ sở dữ liệu, thử lại theo cấu hình,
// hết số lần thử mà chưa có số thì mở cảnh báo nghiệp vụ để chuyên viên nhập bù.
// Lý do kỹ thuật (mã lỗi, bị chặn…) chỉ lưu ở bot_result, hiện ở khu Quản trị.
import { q, one } from '../db.js';
import { readSource as realRead } from './ratesReaders.js';
import { getSettings, getHolidays } from '../settings.js';
import { localDate, localHM, hmToMin, isWorkday, VN_TZ } from '../time.js';

const HAS_NUM = new Set(['ok', 'stale']);
const KIND_LBL = { listed: 'tỷ giá niêm yết', free: 'giá tự do' };

async function sourcesWithMarket(ids) {
  const rows = await q(`select s.*, m.name as market_name, m.tz, m.cur, m.dec, m.intra from source s join market m on m.id = s.market_id order by m.ord, s.kind`);
  return ids ? rows.filter(r => ids.includes(r.id)) : rows;
}

// Mở cảnh báo (mỗi thị trường, loại, ngày chỉ một cảnh báo)
export async function openAlert(a) {
  await q(`insert into alert(market_id, kind, d, level, title, detail, action) values ($1,$2,$3,$4,$5,$6,$7) on conflict (market_id, kind, d) do nothing`,
    [a.market_id, a.kind, a.d, a.level, a.title, a.detail || null, a.action || null]);
}
async function autoClose(marketId, kinds, d, note) {
  await q(`update alert set open = false, closed_at = now(), closed_note = $4 where market_id = $1 and kind = any($2) and d = $3 and open`, [marketId, kinds, d, note]);
}

// Lưu số bot đọc được. Số nhập tay hoặc số lịch sử đã có thì giữ nguyên (người nhập quyết định).
export async function storeReading(src, r, { thr }) {
  const d = r.srcDate || localDate(src.tz);
  const mid = (r.buy + r.sell) / 2;
  const cur = await one(`select flag, mid from rate where market_id = $1 and kind = $2 and d = $3`, [src.market_id, src.kind, d]);
  if (!cur || cur.flag === 'auto') {
    await q(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, src_time, updated_at) values ($1,$2,$3,$4,$5,$6,'auto',$7,$8, now())
      on conflict (market_id, kind, d) do update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, source = excluded.source, src_time = excluded.src_time, updated_at = now()
      where rate.flag = 'auto'`, [src.market_id, src.kind, d, r.buy, r.sell, mid, src.name, r.srcTime || null]);
  }
  const last = await one(`select mid from rate_tick where market_id = $1 and kind = $2 and d = $3 order by at desc limit 1`, [src.market_id, src.kind, d]);
  if (!last || Math.abs(last.mid - mid) > 1e-12) await q(`insert into rate_tick(market_id, kind, d, buy, sell, mid) values ($1,$2,$3,$4,$5,$6)`, [src.market_id, src.kind, d, r.buy, r.sell, mid]);
  await autoClose(src.market_id, ['missing', 'free_missing'], d, 'Bot đã lấy được số');
  // biến động lớn so với ngày có số liền trước
  const prev = await one(`select mid, d::text as d from rate where market_id = $1 and kind = $2 and d < $3 order by d desc limit 1`, [src.market_id, src.kind, d]);
  if (prev && prev.mid > 0) {
    const ch = (mid / prev.mid - 1) * 100;
    if (Math.abs(ch) >= thr.day) {
      const p = Math.abs(ch).toFixed(2).replace('.', ',');
      await openAlert({ market_id: src.market_id, kind: src.kind === 'free' ? 'free_jump' : 'jump', d, level: 'warning',
        title: `${src.market_name} ${ch > 0 ? 'tăng' : 'giảm'} ${p}% so với ngày trước (${KIND_LBL[src.kind]})`,
        detail: `Vượt ngưỡng biến động ${thr.day}% một ngày. Kiểm tra lại trên trang ${src.name}.`, action: 'Xem biểu đồ' });
    }
  }
  return d;
}

// Một lượt chạy. force: bỏ qua giờ chạy, ngày nghỉ và khoảng cách thử lại (nút "Chạy ngay" của Quản trị).
export async function runRates({ trigger = 'cron', user = null, sourceIds = null, force = false, now = new Date(), read = realRead } = {}) {
  const { params, thr } = await getSettings();
  const holidays = await getHolidays();
  const srcs = await sourcesWithMarket(sourceIds);
  const lastSession = Math.max(...params.sessions.map(hmToMin));
  const run = await one(`insert into bot_run(kind, trigger, user_id) values ('rates', $1, $2) returning id`, [trigger, user?.id || null]);
  const due = [];
  for (const s of srcs) {
    if (!s.enabled && !force) continue;
    const dl = localDate(s.tz, now), hm = hmToMin(localHM(s.tz, now));
    if (s.reader === 'manual') {
      // nguồn nhập tay: đến giờ nhắc mà chưa có số thì mở cảnh báo cho chuyên viên
      const vnHm = hmToMin(localHM(VN_TZ, now));
      if (isWorkday(holidays, s.market_id, dl) && vnHm >= hmToMin(thr.remind) && !(await one(`select 1 as x from rate where market_id=$1 and kind=$2 and d=$3`, [s.market_id, s.kind, dl])))
        await openAlert({ market_id: s.market_id, kind: s.kind === 'free' ? 'free_missing' : 'missing', d: dl, level: 'warning', title: `Chưa có ${KIND_LBL[s.kind]} ${s.market_name} hôm nay`, detail: `Đến giờ nhắc ${thr.remind} vẫn chưa nhập.`, action: 'Nhập tay' });
      continue;
    }
    if (!force) {
      if (!isWorkday(holidays, s.market_id, dl)) continue;
      if (hm < hmToMin(s.run_at)) continue;
      const have = await one(`select flag from rate where market_id = $1 and kind = $2 and d = $3`, [s.market_id, s.kind, dl]);
      const keepReading = (s.intra || s.kind === 'free') && hm <= (s.kind === 'free' ? hmToMin(params.p2pSnapshot) : lastSession + params.bot.lastSessionGraceMinutes);
      if (have && (have.flag !== 'auto' || !keepReading)) continue;
      const lastTry = await one(`select extract(epoch from (now() - at)) / 60 as mins from bot_result where source_id = $1 order by at desc limit 1`, [s.id]);
      if (lastTry && lastTry.mins < s.gap - 0.5) continue;
    }
    due.push({ s, dl });
  }
  const results = await Promise.all(due.map(async ({ s, dl }) => ({ s, dl, r: await read({ reader: s.reader, tz: s.tz, cur: s.cur }) })));
  let ok = 0, bad = 0;
  for (const { s, dl, r } of results) {
    await q(`insert into bot_result(run_id, source_id, status, reason, http, ms, buy, sell, src_date, src_time, note, url) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [run.id, s.id, r.status, r.reason || null, r.http || null, r.ms || null, r.buy ?? null, r.sell ?? null, r.srcDate || null, r.srcTime || null, r.note || null, r.url || null]);
    if (HAS_NUM.has(r.status)) {
      ok++;
      await storeReading(s, r, { thr });
      continue;
    }
    bad++;
    const have = await one(`select 1 as x from rate where market_id = $1 and kind = $2 and d = $3`, [s.market_id, s.kind, dl]);
    if (have) continue;
    const tries = (await q(`select at from bot_result where source_id = $1 and at > now() - interval '30 hours' and status not in ('ok', 'stale') order by at desc limit 50`, [s.id]))
      .filter(x => localDate(s.tz, new Date(x.at)) === dl).length;
    if (tries >= s.retry) {
      await openAlert({ market_id: s.market_id, kind: s.kind === 'free' ? 'free_missing' : 'missing', d: dl, level: 'error',
        title: `Chưa có ${KIND_LBL[s.kind]} ${s.market_name} hôm nay`,
        detail: `Hệ thống chưa nhận được số từ ${s.name} sau ${tries} lần thử. Chuyên viên nhập bù để có số hôm nay; bộ phận kỹ thuật đã được báo.`,
        action: s.kind === 'free' ? 'Nhập tay' : 'Nhập bù' });
    }
  }
  const summary = { due: due.length, ok, bad };
  await q(`update bot_run set finished_at = now(), summary = $2::text::jsonb where id = $1`, [run.id, JSON.stringify(summary)]);
  return { runId: run.id, ...summary, results: results.map(({ s, r }) => ({ id: s.id, status: r.status, reason: r.reason || '', buy: r.buy ?? null, sell: r.sell ?? null })) };
}
