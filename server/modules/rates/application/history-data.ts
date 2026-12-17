// Command dữ liệu lịch sử: nạp từ file Excel/CSV, và dữ liệu mẫu cho môi trường thử.
import type { Executor } from '../../../kernel/db/database.js';
import type { EventPublisher } from '../../../kernel/events/event-bus.js';
import type { Input, ImportHistoryInput } from '../../../../shared/contracts/inputs.js';
import type { RateEvent } from '../domain/events.js';
import type { CurrentUser } from '../../../kernel/http/router.js';
import { HttpError } from '../../../kernel/http/errors.js';
import { addDaysYmd, isWeekendYmd, localDate, VN_TZ } from '../../../kernel/time.js';
import type { Market } from '../../../../shared/contracts/catalog.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { BulkRow, RateRepository } from '../infrastructure/rate.repository.js';
import { checkImportRows } from '../domain/import-rows.js';
import { ANCHOR, rng } from '../domain/sample.js';

/** Cổng sang module kế hoạch: tạo kế hoạch mẫu v1 khi thị trường chưa có kế hoạch năm nay. */
export interface SamplePlans { insertSampleIfMissing(marketId: string, year: number, vals: number[], user: { id: number; name: string } | null): Promise<boolean> }

export const sampleAllowed = () => !['production'].includes(process.env.APP_ENV || '') && process.env.ALLOW_SAMPLE !== '0';

export class HistoryData {
  constructor(
    private readonly repo: RateRepository,
    private readonly events: EventPublisher<RateEvent>,
    private readonly db: Executor,
    private readonly deps: { markets(): Promise<Market[]>; settings(): Promise<Settings>; plans: SamplePlans },
  ) {}

  /** Nạp dữ liệu lịch sử (trình duyệt đọc file, gửi lên từng dòng đã tách cột; file lớn chia nhiều phần, các phần sau gửi batchId).
   *  Không ghi đè số bot, nhập tay hay giữ số. mode overwrite: ghi đè số lịch sử cũ cùng ngày; fill: chỉ điền ngày còn trống.
   *  Mỗi dòng nhớ mã lần nạp để xem lại và hoàn tác (Quản trị › Dữ liệu tỷ giá). */
  async import(user: CurrentUser, body: Input<typeof ImportHistoryInput>, ip: string | null) {
    const { rows } = body;
    const markets = new Map((await this.deps.markets()).map(r => [r.id, r]));
    const { errors, good } = checkImportRows(rows, markets, tz => localDate(tz));
    if (errors.length && !body.skipErrors) return { status: 422, body: { error: `Có ${errors.length} dòng lỗi, chưa nạp dòng nào`, errors: errors.slice(0, 200), okRows: good.length } };
    let batchId = body.batchId ?? null, mode = body.mode;
    if (batchId) {
      const b = await this.repo.getBatch(batchId);
      if (!b || b.undone_at || b.user_id !== user.id) throw new HttpError(409, 'Lần nạp này đã đóng, hãy nạp lại file từ đầu');
      mode = b.mode === 'fill' ? 'fill' : 'overwrite';
    } else batchId = await this.repo.createBatch({ userId: user.id, userName: user.name, file: body.file.replace(/ \(phần \d+\)$/, ''), mode, source: body.source });
    const n = await this.repo.insertBulk(good, 'history', body.source, user.id, { overwriteHistory: mode === 'overwrite', batchId });
    await this.repo.addToBatch(batchId, rows.length, n, errors);
    await this.events.publish({ type: 'HistoryImported', rows: rows.length, ok: n,
      audit: { actor: user, type: 'Dữ liệu', action: `Nạp dữ liệu lịch sử ${body.file} (lần nạp #${batchId}, ${mode === 'fill' ? 'chỉ điền ngày trống' : 'ghi đè số lịch sử cùng ngày'}): ${n}/${rows.length} dòng`, detail: { errors: errors.length, batchId }, ip } }, this.db);
    return { ok: n, total: rows.length, skipped: rows.length - n - errors.length, errors: errors.slice(0, 200), batchId };
  }

  /** Dữ liệu mẫu cho dev, uat: chuỗi tỷ giá giả lập, chỉ thêm vào ngày còn trống, nguồn ghi "Dữ liệu mẫu". Production không cho chạy. */
  async loadSample(user: CurrentUser, ip: string | null) {
    if (!sampleAllowed()) throw new HttpError(403, 'Môi trường production không nạp dữ liệu mẫu');
    const r = await this.sample(user);
    await this.events.publish({ type: 'SampleLoaded', ...r,
      audit: { actor: user, type: 'Dữ liệu', action: `Nạp dữ liệu mẫu cho môi trường thử: ${r.rates} dòng tỷ giá, ${r.plans} phiên bản kế hoạch`, ip } }, this.db);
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
    const batchId = await this.repo.createBatch({ userId: user?.id ?? null, userName: user?.name || 'Hệ thống', file: 'Dữ liệu mẫu', mode: 'fill', source: 'Dữ liệu mẫu' });
    const n = await this.repo.insertBulk(rows, 'history', 'Dữ liệu mẫu', user?.id || null, { batchId });
    await this.repo.addToBatch(batchId, rows.length, n, []);
    return { rates: n, plans };
  }
}
