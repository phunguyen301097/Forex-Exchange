// Dữ liệu mẫu cho môi trường thử (dev, uat): chuỗi tỷ giá giả lập để biểu đồ, báo cáo, dự báo có số khi chưa nạp lịch sử thật.
// Chỉ thêm vào ngày còn trống, không đụng số thật; nguồn ghi rõ "Dữ liệu mẫu". Môi trường production không cho chạy.
import { q, one } from './db.js';
import { getSettings } from './settings.js';
import { localDate, VN_TZ, addDaysYmd, isWeekendYmd } from './time.js';

// Mức neo và độ biến động giả định của từng thị trường (chỉ dùng sinh số mẫu)
const ANCHOR = {
  vn: { rate: 26215, sp: 240, g: 0.025, vol: 0.0018 }, la: { rate: 21650, sp: 140, g: 0.07, vol: 0.0025, free: 22480 },
  pe: { rate: 3.7465, sp: 0.009, g: 0, vol: 0.003 }, bi: { rate: 2978.5, sp: 12, g: 0.07, vol: 0.0015, free: 7380 },
  tz: { rate: 2452, sp: 50, g: 0.04, vol: 0.0025 }, ht: { rate: 131.2, sp: 3.5, g: 0.06, vol: 0.0025 },
  mz: { rate: 63.92, sp: 0.64, g: 0.03, vol: 0.001, free: 68.9 }, mm: { rate: 2100, sp: 0, g: 0.08, vol: 0.0004, free: 4420 },
  do: { rate: 63.55, sp: 0.6, g: 0.045, vol: 0.002 },
};
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export async function insertRates(rows, flag, source, userId = null, { overwriteHistory = false } = {}) {
  let n = 0;
  for (let k = 0; k < rows.length; k += 4000) {
    const part = rows.slice(k, k + 4000).map(([market_id, kind, d, buy, sell, mid]) => ({ market_id, kind, d, buy, sell, mid }));
    const r = await q(`insert into rate(market_id, kind, d, buy, sell, mid, flag, source, updated_by)
      select x.market_id, x.kind, x.d, x.buy, x.sell, x.mid, $2, $3, $4 from jsonb_to_recordset($1::text::jsonb) as x(market_id text, kind text, d date, buy numeric, sell numeric, mid numeric)
      on conflict (market_id, kind, d) do ${overwriteHistory ? `update set buy = excluded.buy, sell = excluded.sell, mid = excluded.mid, source = excluded.source, updated_by = excluded.updated_by, updated_at = now() where rate.flag = 'history'` : 'nothing'}
      returning 1 as x`, [JSON.stringify(part), flag, source, userId]);
    n += r.length;
  }
  return n;
}

export async function sampleHistory(user) {
  const { params } = await getSettings();
  const today = localDate(VN_TZ), Y = Number(today.slice(0, 4));
  const start = `${Y - params.historyYears + 1}-01-01`, end = addDaysYmd(today, -1);
  const days = []; for (let d = start; d <= end; d = addDaysYmd(d, 1)) if (!isWeekendYmd(d)) days.push(d);
  const markets = await q(`select id, has_free from market order by ord`);
  const rows = []; let plans = 0;
  for (const [k, m] of markets.entries()) {
    const A = ANCHOR[m.id]; if (!A) continue;
    const R = rng(20261211 + k * 101);
    const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
    // neo vào số thật cũ nhất nếu đã có, để chuỗi mẫu nối liền số thật
    const first = await one(`select d::text as d, mid from rate where market_id = $1 and kind = 'listed' and flag <> 'history' order by d limit 1`, [m.id]);
    const anchor = first?.mid || A.rate;
    const N = days.length; let n = 0, nf = 0;
    for (let j = 0; j < N; j++) {
      const i = N - 1 - j, mid = anchor * Math.exp(-A.g * j / 260 + n); n = n * 0.997 + A.vol * gauss();
      const half = A.sp * mid / A.rate / 2;
      rows.push([m.id, 'listed', days[i], mid - half, mid + half, mid]);
      if (m.has_free && A.free) { const f = A.free * Math.exp(-A.g * 1.4 * j / 260 + nf); nf = nf * 0.995 + A.vol * 3 * gauss(); rows.push([m.id, 'free', days[i], f, f, f]); }
    }
    // kế hoạch năm nay mẫu (v1) nếu thị trường chưa có kế hoạch nào
    if (!(await one(`select 1 as x from plan_version where market_id = $1 and year = $2`, [m.id, Y]))) {
      const vals = [...Array(12)].map((_, mo) => +(anchor * (1 + A.g * (mo - 6) / 12) * 0.995).toFixed(6));
      await q(`insert into plan_version(market_id, year, v, eff, vals, note, by_name, user_id) values ($1,$2,1,$3,$4,'Kế hoạch mẫu cho môi trường thử',$5,$6)`, [m.id, Y, `${Y}-01-01`, vals, user?.name || 'Hệ thống', user?.id || null]);
      plans++;
    }
  }
  const n = await insertRates(rows, 'history', 'Dữ liệu mẫu', user?.id || null);
  await q(`insert into import_batch(user_name, file, rows, ok, note) values ($1, 'Dữ liệu mẫu', $2, $3, 'Môi trường thử')`, [user?.name || 'Hệ thống', rows.length, n]);
  return { rates: n, plans };
}
