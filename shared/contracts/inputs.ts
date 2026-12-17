// Đầu vào của mọi API (thân yêu cầu, tham số truy vấn, mã trong đường dẫn), khai báo bằng zod.
// Tầng http của từng module gọi parse(schema, …) rồi mới gọi use case; use case nhận dữ liệu đã đúng kiểu.
// Kiểm tra cần CSDL (thị trường có tồn tại, ngày có ở tương lai theo giờ nước sở tại…) vẫn nằm trong use case.
// Câu báo lỗi giữ nguyên văn như bản trước.
import { z } from 'zod';
import { isRole, type Role } from './auth.js';
import { body, str, optStr, flag, optFlag, required, match, optMatch, optInt, optNum, posNum, intOr, optIntQuery, fail, idParam, YMD, HM, EMAIL } from './schema-kit.js';

export { idParam };
export type Input<S extends z.ZodType> = z.output<S>;

/* ---------- Đăng nhập, người dùng ---------- */
export const LoginInput = body({
  email: str({ trim: true }).transform(s => s.toLowerCase()),
  password: str(),
}).refine(v => !!v.email && !!v.password, { message: 'Nhập email và mật khẩu' });

/** next kiểm tra theo chính sách mật khẩu hiện hành (độ dài tối thiểu nằm trong tham số hệ thống) ở use case. */
export const ChangePasswordInput = body({ current: str(), next: z.unknown() });

const role = z.unknown().refine(isRole, { message: 'Vai trò không hợp lệ' }).transform(v => v as Role);
export const CreateUserInput = body({
  email: str({ trim: true }).transform(s => s.toLowerCase()).refine(s => EMAIL.test(s), { message: 'Email không hợp lệ' }),
  name: required('Cần họ tên'),
  unit: str({ trim: true }),
  role,
});
/** Khoá không gửi thì giữ nguyên. */
export const UpdateUserInput = body({
  role: z.unknown().transform((v, ctx) => (v == null ? undefined : isRole(v) ? v : fail(ctx, 'Vai trò không hợp lệ'))),
  active: optFlag,
  name: optStr({ trim: true }),
  unit: optStr({ trim: true }),
  unlock: flag,
});

/* ---------- Danh mục: ngày nghỉ ---------- */
export const AddHolidayInput = body({
  markets: z.unknown().transform(v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') as string[] : [])),
  note: z.unknown(),
  repeat: flag,
  md: z.unknown(),
  d: z.unknown(),
}).transform((v, ctx) => {
  if (!v.markets.length) return fail(ctx, 'Chọn ít nhất một thị trường');
  const note = String(v.note || '').trim();
  if (!note) return fail(ctx, 'Cần ghi chú ngày nghỉ');
  if (v.repeat) {
    if (!/^\d{2}-\d{2}$/.test(String(v.md || ''))) return fail(ctx, 'Ngày lặp lại dạng MM-DD');
    return { markets: v.markets, note, md: String(v.md), d: null };
  }
  if (!YMD.test(String(v.d || ''))) return fail(ctx, 'Ngày dạng YYYY-MM-DD');
  return { markets: v.markets, note, md: null, d: String(v.d) };
});

/* ---------- Danh mục: thị trường ---------- */
const MARKET_ID = /^[a-z][a-z0-9]{1,5}$/;
const tzField = z.unknown().transform((v, ctx) => {
  if (v === undefined) return undefined;
  try { new Intl.DateTimeFormat('en', { timeZone: String(v) }); return String(v); } catch { return fail(ctx, 'Múi giờ không hợp lệ'); }
});
const marketFields = {
  name: optStr({ trim: true, max: 60 }),
  cur: optMatch(/^[A-Z]{3}$/, 'Mã tiền 3 chữ in hoa, ví dụ XAF'),
  dec: optInt(0, 4, 'Số chữ số thập phân'),
  tz: tzField,
  i: optNum(-0.5, 5, 'Lãi suất'),
  pi: optNum(-0.5, 50, 'Lạm phát'),
  intra: optFlag,
  intra_note: optStr({ trim: true, max: 200 }),
  has_free: optFlag,
  rule: optStr({ max: 500 }),
  aliases: optStr({ trim: true, max: 300 }),
  ord: optInt(1, 999, 'Thứ tự'),
};
/** Thêm thị trường: mã 2 đến 6 ký tự chữ thường (dùng trong địa chỉ trang), tên, mã tiền, múi giờ là bắt buộc. */
export const CreateMarketInput = body({ id: z.unknown(), ...marketFields }).transform((v, ctx) => {
  const id = String(v.id || '').trim().toLowerCase();
  if (!MARKET_ID.test(id)) return fail(ctx, 'Mã thị trường 2 đến 6 ký tự, chữ thường không dấu, ví dụ cm');
  if (!v.name) return fail(ctx, 'Cần tên thị trường');
  if (!v.cur) return fail(ctx, 'Cần mã tiền');
  if (!v.tz) return fail(ctx, 'Cần múi giờ');
  return { ...v, id, name: v.name, cur: v.cur, tz: v.tz };
});
/** Sửa thị trường: khoá không gửi thì giữ nguyên; active true là khôi phục thị trường đã xoá. */
export const UpdateMarketInput = body({ ...marketFields, active: optFlag });

/* ---------- Kế hoạch ---------- */
const twelve = (v: unknown): string | number[] => {
  if (!Array.isArray(v) || v.length !== 12) return 'Cần đủ 12 tháng';
  const out: number[] = [];
  for (const [k, x] of v.entries()) { const n = Number(x); if (!Number.isFinite(n) || n <= 0) return `Tháng ${k + 1} phải là số dương`; out.push(n); }
  return out;
};
/** Một phiên bản kế hoạch: vals là tỷ giá trung bình 12 tháng; tên, tỷ giá tháng 12 năm trước, giá mua, bán có thể bỏ trống. */
const planItem = (v: Record<string, unknown>, ctx: z.RefinementCtx, needNote: boolean) => {
  const year = Number(v.year);
  if (!Number.isInteger(year)) return fail(ctx, 'Năm không hợp lệ');
  const eff = String(v.eff || '');
  if (!YMD.test(eff) || Number(eff.slice(0, 4)) > year + 1) return fail(ctx, 'Ngày hiệu lực không hợp lệ');
  const vals = twelve(v.vals);
  if (typeof vals === 'string') return fail(ctx, vals);
  const opt12 = (x: unknown, what: string) => { if (x == null) return null; const r = twelve(x); return typeof r === 'string' ? fail(ctx, `${what}: ${r.toLowerCase()}`) : r; };
  const buy = opt12(v.buy, 'Tỷ giá mua'), sell = opt12(v.sell, 'Tỷ giá bán');
  const base = v.base == null || v.base === '' ? null : Number(v.base);
  if (base != null && (!Number.isFinite(base) || base <= 0)) return fail(ctx, 'Tỷ giá tháng 12 năm trước phải là số dương');
  const name = v.name == null ? null : String(v.name).trim().slice(0, 120) || null;
  const note = String(v.note || '').trim();
  if (needNote && note.length < 3) return fail(ctx, 'Cần ghi lý do để lưu vết');
  return { market: v.market, year, eff, vals, buy, sell, base, name, note };
};
export const CreatePlanInput = body({ market: z.unknown(), year: z.unknown(), eff: z.unknown(), vals: z.unknown(), buy: z.unknown(), sell: z.unknown(), base: z.unknown(), name: z.unknown(), note: z.unknown(), draft: flag })
  .transform((v, ctx) => ({ ...planItem(v, ctx, true), draft: v.draft }));
/** Tải file kế hoạch theo mẫu: nhiều phiên bản một lần, cùng một lý do, lưu nháp hoặc ban hành. */
export const ImportPlanInput = body({ items: z.unknown(), note: z.unknown(), draft: flag })
  .transform((v, ctx) => {
    const note = String(v.note || '').trim();
    if (note.length < 3) return fail(ctx, 'Cần ghi lý do để lưu vết');
    if (!Array.isArray(v.items) || !v.items.length) return fail(ctx, 'File không có phiên bản kế hoạch nào có số');
    if (v.items.length > 500) return fail(ctx, 'Tối đa 500 phiên bản mỗi lần tải');
    const items = v.items.map(x => planItem({ ...(x as Record<string, unknown>), note }, ctx, false));
    return { items, note, draft: v.draft };
  });

/* ---------- Dự báo ---------- */
export const LockForecastInput = body({
  vals: z.unknown().refine(v => !!v && typeof v === 'object', { message: 'Thiếu số dự báo' }).transform(v => v as Record<string, unknown>),
});
export const ForecastRunInput = body({
  ms: z.unknown().transform(v => Math.round(Number(v) || 0)),
  scope: str({ max: 100 }),
  horizon: str({ max: 200 }),
});

/* ---------- Nhập tay, chạy song song, cảnh báo ---------- */
const BuySell = body({ buy: posNum('Giá mua'), sell: posNum('Giá bán') });
export const ManualEntryInput = body({
  market: z.unknown(),
  kind: z.unknown().transform(v => (v === 'free' ? 'free' as const : 'listed' as const)),
  d: z.unknown().transform((v, ctx) => (!v ? undefined : YMD.test(String(v)) ? String(v) : fail(ctx, 'Ngày không hợp lệ'))),
  reason: required('Cần ghi nguồn lấy số và lý do', 3),
  buy: z.unknown(), sell: z.unknown(), value: z.unknown(),
  confirm: flag,
}).transform((v, ctx) => {
  // Giá tự do có thể gửi một số (value); còn lại cần mua, bán và giá bán không thấp hơn giá mua
  if (v.kind === 'free' && v.value != null) {
    const r = posNum('Giá tự do').safeParse(v.value);
    if (!r.success) return fail(ctx, r.error.issues[0].message);
    return { ...v, buy: r.data, sell: r.data };
  }
  const r = BuySell.safeParse({ buy: v.buy, sell: v.sell });
  if (!r.success) return fail(ctx, r.error.issues[0].message);
  if (r.data.sell < r.data.buy) return fail(ctx, 'Giá bán không được thấp hơn giá mua');
  return { ...v, buy: r.data.buy, sell: r.data.sell };
});
export const ParallelEntryInput = body({ market: z.unknown(), d: match(YMD, 'Ngày không hợp lệ'), buy: posNum('Giá mua'), sell: posNum('Giá bán') });
export const CloseAlertInput = body({ note: str({ def: 'Đóng tay', max: 300 }) });

/* ---------- Dữ liệu lịch sử ---------- */
export const ImportHistoryInput = body({
  rows: z.unknown().transform((v, ctx) => {
    const rows = Array.isArray(v) ? (v as unknown[]).map(r => (Array.isArray(r) ? r : [])) : [];
    if (!rows.length) return fail(ctx, 'File không có dòng dữ liệu');
    if (rows.length > 60000) return fail(ctx, 'Mỗi lần nạp tối đa 60.000 dòng');
    return rows as unknown[][];
  }),
  skipErrors: flag,
  source: str({ def: 'Nạp dữ liệu lịch sử', max: 100 }),
  file: str({ max: 200 }),
  /** Phần tiếp theo của cùng một file (file lớn chia nhiều phần): mã lần nạp do phần đầu trả về */
  batchId: optIntQuery,
  /** overwrite: ghi đè số lịch sử cùng ngày (mặc định); fill: chỉ điền ngày còn trống */
  mode: z.unknown().transform(v => (v === 'fill' ? 'fill' as const : 'overwrite' as const)),
});

/* ---------- Quản lý dữ liệu tỷ giá (Quản trị) ---------- */
/** Ngày có thật (YMD chỉ kiểm tra dạng: 2020-13-01 vẫn qua). */
const realYmd = (v: string) => { if (!YMD.test(v)) return false; const t = Date.parse(v + 'T00:00:00Z'); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; };
const ymdReq = (msg: string) => z.unknown().transform((v, ctx) => (realYmd(String(v ?? '')) ? String(v) : fail(ctx, msg)));
const ymdOpt = (name: string) => z.unknown().transform((v, ctx) => (v == null || v === '' ? undefined : realYmd(String(v)) ? String(v) : fail(ctx, name + ' dạng YYYY-MM-DD')));
const kindOf = z.unknown().transform(v => (v === 'free' ? 'free' as const : v === 'listed' ? 'listed' as const : undefined));
export const RATE_ORIGINS = ['auto', 'manual', 'history', 'held'] as const;
/** Bộ lọc dòng số: dùng cho xem, xuất, xoá và sửa hàng loạt theo khoảng. */
export const RateFilterInput = body({
  market: optStr({ trim: true, max: 40 }),
  kind: kindOf,
  from: ymdOpt('Từ ngày'),
  to: ymdOpt('Đến ngày'),
  origin: z.unknown().transform(v => ((RATE_ORIGINS as readonly unknown[]).includes(v) ? v as (typeof RATE_ORIGINS)[number] : undefined)),
  batch: optIntQuery,
  flagged: z.unknown().transform(v => v === '1' || v === 'true' || v === true),
  page: intOr(1, 1),
  size: intOr(50, 1, 500),
});
const RateKeyInput = z.object({ market: z.string().min(1).max(40), kind: z.enum(['listed', 'free']), d: z.string().refine(realYmd, 'Ngày không hợp lệ') });
/** Sửa hoặc thêm một dòng số (Quản trị). Lệch lớn so với ngày liền trước thì cần confirm. */
export const SaveRateInput = body({
  market: required('Chọn thị trường'),
  kind: z.unknown().transform(v => (v === 'free' ? 'free' as const : 'listed' as const)),
  d: ymdReq('Ngày không hợp lệ'),
  buy: z.unknown(), sell: z.unknown(),
  reason: required('Cần ghi lý do sửa số', 3),
  confirm: flag,
}).transform((v, ctx) => {
  const r = BuySell.safeParse({ buy: v.buy, sell: v.sell });
  if (!r.success) return fail(ctx, r.error.issues[0].message);
  if (r.data.sell < r.data.buy) return fail(ctx, 'Giá bán không được thấp hơn giá mua');
  return { ...v, buy: r.data.buy, sell: r.data.sell };
});
/** Xoá: theo danh sách dòng đã chọn (tối đa 5.000), hoặc theo khoảng (thị trường, loại, từ ngày, đến ngày bắt buộc). */
export const DeleteRatesInput = body({
  keys: z.unknown().transform((v, ctx) => {
    if (v == null) return undefined;
    const r = z.array(RateKeyInput).max(5000, 'Mỗi lần xoá tối đa 5.000 dòng').safeParse(v);
    return r.success ? r.data : fail(ctx, r.error.issues[0].message);
  }),
  range: z.unknown().transform((v, ctx) => {
    if (v == null) return undefined;
    const r = z.object({ market: z.string().min(1, 'Chọn thị trường'), kind: z.enum(['listed', 'free']), from: z.string().refine(realYmd, 'Từ ngày không hợp lệ'), to: z.string().refine(realYmd, 'Đến ngày không hợp lệ') }).safeParse(v);
    if (!r.success) return fail(ctx, r.error.issues[0].message);
    return r.data.from > r.data.to ? fail(ctx, 'Từ ngày phải trước đến ngày') : r.data;
  }),
  reason: required('Cần ghi lý do xoá', 3),
}).transform((v, ctx) => (!v.keys?.length && !v.range ? fail(ctx, 'Chọn dòng cần xoá hoặc khoảng ngày') : v));
/** Sửa hàng loạt: nhân mua, bán, trung bình trong một khoảng với một hệ số (vd nạp nhầm đơn vị nghìn). */
export const ScaleRatesInput = body({
  market: required('Chọn thị trường'),
  kind: z.unknown().transform(v => (v === 'free' ? 'free' as const : 'listed' as const)),
  from: ymdReq('Từ ngày không hợp lệ'),
  to: ymdReq('Đến ngày không hợp lệ'),
  factor: z.unknown().transform((v, ctx) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n !== 1 && n <= 1e6 ? n : fail(ctx, 'Hệ số phải là số dương khác 1'); }),
  reason: required('Cần ghi lý do', 3),
}).transform((v, ctx) => (v.from > v.to ? fail(ctx, 'Từ ngày phải trước đến ngày') : v));
export const RestoreTrashInput = body({
  ids: z.unknown().transform((v, ctx) => { const r = z.array(z.number().int().positive()).min(1, 'Chọn dòng cần khôi phục').max(5000).safeParse(v); return r.success ? r.data : fail(ctx, r.error.issues[0].message); }),
});
export const UndoBatchInput = body({ reason: required('Cần ghi lý do hoàn tác', 3) });
export const RowHistoryQuery = body({ market: required('Chọn thị trường'), kind: z.unknown().transform(v => (v === 'free' ? 'free' as const : 'listed' as const)), d: ymdReq('Ngày không hợp lệ') });

/* ---------- Nguồn và bot ---------- */
export const SOURCE_LEVELS = ['API', 'Đọc trang web', 'Nhập tay'] as const;
/** Sửa cấu hình nguồn: khoá không gửi thì giữ nguyên; run_at2 gửi null hoặc rỗng là bỏ lần chạy thứ 2. */
export const UpdateSourceInput = body({
  name: optStr({ trim: true, max: 100 }),
  lvl: z.unknown().transform(v => ((SOURCE_LEVELS as readonly unknown[]).includes(v) ? v as (typeof SOURCE_LEVELS)[number] : undefined)),
  rule: optStr({ max: 500 }),
  run_at: optMatch(HM, 'Giờ chạy dạng HH:MM'),
  run_at2: z.unknown().transform((v, ctx) => (v === undefined ? undefined : v === null || v === '' ? null : typeof v === 'string' && HM.test(v) ? v : fail(ctx, 'Giờ chạy lần 2 dạng HH:MM'))),
  lag: optInt(0, 3, 'Lệch ngày'),
  retry: optInt(0, 10, 'Số lần thử lại'),
  gap: optInt(1, 120, 'Khoảng cách thử lại'),
  fallback: optStr({ max: 100 }),
  enabled: optFlag,
  /** Hạn nhập bù (giờ sở tại): quá giờ này ngày làm việc chưa có số thì giữ số ngày trước. */
  deadline: optMatch(HM, 'Hạn nhập bù dạng HH:MM'),
  /** Đổi bộ đọc của nguồn (mã trong GET admin/readers); manual là nhập tay. */
  reader: optStr({ trim: true, max: 40 }),
  /** Tham số riêng của bộ đọc (xem shared/contracts/readers.ts); server lọc theo bộ đọc của nguồn. */
  opts: z.unknown().transform(v => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : undefined)),
});
export const RunBotInput = body({
  kind: z.unknown().transform(v => (v === 'news' ? 'news' as const : 'rates' as const)),
  sourceId: z.unknown().transform(v => (v ? String(v) : null)),
});
/** GET admin/public-view/stats: số ngày gần nhất (mặc định 7). */
export const PublicViewStatsQuery = body({ days: intOr(7, 1, 90) });
export const BotResultsQuery = body({ days: intOr(2, 1, 30), source: z.unknown().transform(v => (v ? String(v) : null)) });

/* ---------- Tin tức ---------- */
export const NewsQuery = body({ hours: optIntQuery });

/* ---------- Nhật ký ---------- */
const optText = z.unknown().transform(v => (v ? String(v) : undefined));
const optYmd = z.unknown().transform(v => (typeof v === 'string' && YMD.test(v) ? v : undefined));
export const AuditFilterInput = body({ type: optText, user: optText, q: optText, from: optYmd, to: optYmd });
export const AuditQuery = body({ type: optText, user: optText, q: optText, from: optYmd, to: optYmd, size: intOr(20, 10, 200), page: intOr(1, 1) });
export type AuditFilter = Input<typeof AuditFilterInput>;
export const ExportLogInput = body({ what: str({ def: 'Xuất file', max: 300 }) });
