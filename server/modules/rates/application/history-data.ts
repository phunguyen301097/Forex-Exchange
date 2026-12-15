// Command dữ liệu lịch sử: nạp từ file Excel/CSV, và dữ liệu mẫu cho môi trường thử.
import type { AuditTrail } from '../../../kernel/audit.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError, bad } from '../../../kernel/http/errors.js';
import { addDaysYmd, isWeekendYmd, localDate, VN_TZ, YMD } from '../../../kernel/time.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { BulkRow, RateRepository } from '../infrastructure/rate.repository.js';

/** Cổng sang module kế hoạch: tạo kế hoạch mẫu v1 khi thị trường chưa có kế hoạch năm nay. */
export interface SamplePlans { insertSampleIfMissing(marketId: string, year: number, vals: number[], user: { id: number; name: string } | null): Promise<boolean> }

// Mức neo và độ biến động giả định của từng thị trường (chỉ dùng sinh số mẫu)
const ANCHOR: Record<string, { rate: number; sp: number; g: number; vol: number; free?: number }> = {
  vn: { rate: 26215, sp: 240, g: 0.025, vol: 0.0018 }, la: { rate: 21650, sp: 140, g: 0.07, vol: 0.0025, free: 22480 },
  pe: { rate: 3.7465, sp: 0.009, g: 0, vol: 0.003 }, bi: { rate: 2978.5, sp: 12, g: 0.07, vol: 0.0015, free: 7380 },
  tz: { rate: 2452, sp: 50, g: 0.04, vol: 0.0025 }, ht: { rate: 131.2, sp: 3.5, g: 0.06, vol: 0.0025 },
  mz: { rate: 63.92, sp: 0.64, g: 0.03, vol: 0.001, free: 68.9 }, mm: { rate: 2100, sp: 0, g: 0.08, vol: 0.0004, free: 4420 },
  do: { rate: 63.55, sp: 0.6, g: 0.045, vol: 0.002 },
};
function rng(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export const sampleAllowed = () => !['production'].includes(process.env.APP_ENV || '') && process.env.ALLOW_SAMPLE !== '0';

export class HistoryData {
  constructor(
    private readonly repo: RateRepository,
    private readonly audit: AuditTrail,
    private readonly deps: { markets(): Promise<Market[]>; settings(): Promise<Settings>; plans: SamplePlans },
  ) {}

  /** Nạp dữ liệu lịch sử (trình duyệt đọc file, gửi lên từng dòng đã tách cột).
   *  Không ghi đè số bot hoặc chuyên viên đã nhập; ghi đè số lịch sử cũ cùng ngày. */
  async import(user: CurrentUser, body: any, ip: string | null) {
    const rows: unknown[][] = Array.isArray(body?.rows) ? body.rows : [];
    if (!rows.length) throw bad('File không có dòng dữ liệu');
    if (rows.length > 60000) throw bad('Mỗi lần nạp tối đa 60.000 dòng');
    const markets = new Map((await this.deps.markets()).map(r => [r.id, r]));
    const errors: { line: number; error: string }[] = [], good: BulkRow[] = [];
    rows.forEach((r: any[], k) => {
      const [mk, kind0, d, b, s, md] = r;
      const m = markets.get(String(mk || '').trim().toLowerCase()), kind = kind0 === 'free' || kind0 === 'tự do' ? 'free' : 'listed';
      const line = k + 2;
      if (!m) return errors.push({ line, error: 'Mã thị trường không đúng' });
      if (kind === 'free' && !m.has_free) return errors.push({ line, error: 'Thị trường này không theo dõi giá tự do' });
      if (!YMD.test(String(d || ''))) return errors.push({ line, error: 'Ngày không đúng dạng YYYY-MM-DD' });
      if (d > localDate(m.tz)) return errors.push({ line, error: 'Ngày trong tương lai' });
      const buy = b === '' || b == null ? null : Number(b), sell = s === '' || s == null ? null : Number(s);
      let mid = md === '' || md == null ? null : Number(md);
      if (mid == null && buy! > 0 && sell! > 0) mid = (buy! + sell!) / 2;
      if (!(mid! > 0) || (buy != null && !(buy > 0)) || (sell != null && !(sell > 0))) return errors.push({ line, error: 'Số không hợp lệ' });
      good.push([m.id, kind, d, buy, sell, mid!]);
    });
    if (errors.length && !body.skipErrors) return { status: 422, body: { error: `Có ${errors.length} dòng lỗi, chưa nạp dòng nào`, errors: errors.slice(0, 200), okRows: good.length } };
    const src = String(body.source || 'Nạp dữ liệu lịch sử').slice(0, 100);
    const n = await this.repo.insertBulk(good, 'history', src, user.id, { overwriteHistory: true });
    await this.repo.logImport(user.name, String(body.file || '').slice(0, 200), rows.length, n, errors.length ? `Bỏ qua ${errors.length} dòng lỗi` : null);
    await this.audit.record({ actor: user, type: 'Dữ liệu', action: `Nạp dữ liệu lịch sử ${body.file || ''}: ${n}/${rows.length} dòng`, detail: { errors: errors.length }, ip });
    return { ok: n, total: rows.length, skipped: rows.length - n - errors.length, errors: errors.slice(0, 200) };
  }

  /** Dữ liệu mẫu cho dev, uat: chuỗi tỷ giá giả lập, chỉ thêm vào ngày còn trống, nguồn ghi "Dữ liệu mẫu". Production không cho chạy. */
  async loadSample(user: CurrentUser, ip: string | null) {
    if (!sampleAllowed()) throw new HttpError(403, 'Môi trường production không nạp dữ liệu mẫu');
    const r = await this.sample(user);
    await this.audit.record({ actor: user, type: 'Dữ liệu', action: `Nạp dữ liệu mẫu cho môi trường thử: ${r.rates} dòng tỷ giá, ${r.plans} phiên bản kế hoạch`, ip });
    return r;
  }

  async sample(user: { id: number; name: string } | null) {
    const { params } = await this.deps.settings();
    const today = localDate(VN_TZ), Y = Number(today.slice(0, 4));
    const start = `${Y - params.historyYears + 1}-01-01`, end = addDaysYmd(today, -1);
    const days: string[] = [];
    for (let d = start; d <= end; d = addDaysYmd(d, 1)) if (!isWeekendYmd(d)) days.push(d);
    const markets = await this.deps.markets();
    const rows: BulkRow[] = [];
    let plans = 0;
    for (const [k, m] of markets.entries()) {
      const A = ANCHOR[m.id];
      if (!A) continue;
      const R = rng(20261211 + k * 101);
      const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
      // neo vào số thật cũ nhất nếu đã có, để chuỗi mẫu nối liền số thật
      const first = await this.repo.firstNonHistory(m.id);
      const anchor = first?.mid || A.rate;
      const N = days.length;
      let n = 0, nf = 0;
      for (let j = 0; j < N; j++) {
        const i = N - 1 - j, mid = anchor * Math.exp(-A.g * j / 260 + n);
        n = n * 0.997 + A.vol * gauss();
        const half = A.sp * mid / A.rate / 2;
        rows.push([m.id, 'listed', days[i], mid - half, mid + half, mid]);
        if (m.has_free && A.free) { const f = A.free * Math.exp(-A.g * 1.4 * j / 260 + nf); nf = nf * 0.995 + A.vol * 3 * gauss(); rows.push([m.id, 'free', days[i], f, f, f]); }
      }
      // kế hoạch năm nay mẫu (v1) nếu thị trường chưa có kế hoạch nào
      const vals = [...Array(12)].map((_, mo) => +(anchor * (1 + A.g * (mo - 6) / 12) * 0.995).toFixed(6));
      if (await this.deps.plans.insertSampleIfMissing(m.id, Y, vals, user)) plans++;
    }
    const n = await this.repo.insertBulk(rows, 'history', 'Dữ liệu mẫu', user?.id || null);
    await this.repo.logImport(user?.name || 'Hệ thống', 'Dữ liệu mẫu', rows.length, n, 'Môi trường thử');
    return { rates: n, plans };
  }
}
