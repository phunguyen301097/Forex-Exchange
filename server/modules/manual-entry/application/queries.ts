// Query của module nhập tay: vết sửa số gần đây, bảng đối chiếu chạy song song (ĐX2).
import { addDaysYmd, isWorkday, localDate, VN_TZ } from '../../../kernel/time.js';
import type { ParallelView } from '../../../../shared/contracts/parallel.js';
import { parallelCell } from '../domain/rules.js';
import type { EditRepository } from '../infrastructure/edit.repository.js';
import type { ManualEntryDeps } from './ports.js';

export class ManualEntryQueries {
  constructor(private readonly repo: EditRepository, private readonly deps: ManualEntryDeps) {}

  edits() { return this.repo.list(); }

  /** Số bot đọc được so với số chuyên viên nhập song song, từng ngày làm việc từ parallelFrom. */
  async parallel(): Promise<ParallelView> {
    const { params, thr } = await this.deps.settings();
    const from = params.parallelFrom;
    if (!from) return { from: null, days: [], cells: {}, match: thr.match };
    const to = localDate(VN_TZ);
    const [holidays, markets, bot, auto, man] = await Promise.all([
      this.deps.holidays(), this.deps.markets(), this.deps.botListedSince(from), this.deps.rates.autoListedSince(from), this.repo.parallelSince(from),
    ]);
    const days: string[] = [];
    for (let d = from; d <= to; d = addDaysYmd(d, 1)) if (![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) days.push(d);
    const key = (a: string, b: string) => a + '|' + b;
    // số bot: lấy số bot đã lưu, số đọc được trong nhật ký bot (theo ngày công bố) ghi đè
    const B = new Map([...auto.map(r => [key(r.market_id, r.d), r.mid] as const), ...bot.map(r => [key(r.market_id, r.d), r.mid] as const)]);
    const H = new Map(man.map(r => [key(r.market_id, r.d), r.mid]));
    const cells: ParallelView['cells'] = {};
    for (const m of markets) cells[m.id] = days.map(d => parallelCell(isWorkday(holidays, m.id, d), B.get(key(m.id, d)), H.get(key(m.id, d)), thr.match));
    return { from, days, cells, match: thr.match };
  }
}
