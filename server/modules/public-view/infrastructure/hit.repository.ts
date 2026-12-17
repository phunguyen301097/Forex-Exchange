// Đếm lượt gọi API công khai theo phút và theo khách (mã băm, không lưu IP): giới hạn tần suất và thống kê lượt xem.
import { createHash } from 'node:crypto';
import type { Executor } from '../../../kernel/db/database.js';
import { localDate, VN_TZ } from '../../../kernel/time.js';

/** Mã khách: băm IP kèm ngày và khoá bí mật của máy chủ, đổi mỗi ngày nên không lần ra người xem qua nhiều ngày. */
export function visitorId(ip: string | null, now = new Date()): string {
  const salt = process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || 'ty-gia';
  return createHash('sha256').update(salt + '|' + localDate(VN_TZ, now) + '|' + (ip || '-')).digest('hex').slice(0, 32);
}

export class HitRepository {
  constructor(private readonly db: Executor) {}

  /** Cộng một lượt trong phút hiện tại; open: lượt mở trang (public/bootstrap); lượt quá perMinute đếm vào limited.
   *  Trả về số lượt của khách trong phút này. */
  async hit(visitor: string, open: boolean, perMinute: number): Promise<number> {
    const [r] = await this.db.query<{ n: number }>(`insert into public_hit(minute, visitor, n, opens) values (date_trunc('minute', now()), $1, 1, $2)
      on conflict (minute, visitor) do update set n = public_hit.n + 1, opens = public_hit.opens + excluded.opens,
        limited = public_hit.limited + (case when public_hit.n + 1 > $3 then 1 else 0 end) returning n`, [visitor, open ? 1 : 0, perMinute]);
    return Number(r.n);
  }

  /** Theo ngày giờ Việt Nam: lượt mở trang, số khách, số lần gọi, số lần bị chặn vì gọi quá nhanh. */
  stats(days: number) {
    return this.db.query<{ d: string; opens: number; visitors: number; calls: number; limited: number }>(`select (minute at time zone 'Asia/Ho_Chi_Minh')::date::text as d,
        sum(opens)::int as opens, count(distinct visitor)::int as visitors, sum(n)::int as calls, sum(limited)::int as limited
      from public_hit where minute >= now() - make_interval(days => $1) group by 1 order by 1 desc`, [days]);
  }

  purge(keepDays: number) {
    return this.db.query(`delete from public_hit where minute < now() - make_interval(days => $1)`, [keepDays]);
  }
}
