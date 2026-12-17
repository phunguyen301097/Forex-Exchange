// Read model "dữ liệu ban đầu" (phía đọc của CQRS): đọc thẳng bảng của nhiều module bằng vài câu gộp đã tối ưu,
// không qua tầng command. Chỉ đọc, không ghi. Các câu chạy song song (Promise.all) ở tầng application.
import type { Executor } from '../../../kernel/db/database.js';

export class BootstrapReadModel {
  constructor(private readonly db: Executor) {}

  /** Nến trong ngày (mở, cao, thấp, đóng, số lần đổi) của thị trường có giao dịch trong ngày, từ ngày from. */
  dayCandles(from: string) {
    return this.db.query(`select t.market_id, t.d::text as d, min(t.mid) as l, max(t.mid) as h,
         (array_agg(t.mid order by t.at))[1] as o, (array_agg(t.mid order by t.at desc))[1] as c, count(*)::int as n
       from rate_tick t join market m on m.id = t.market_id where m.intra and t.kind = 'listed' and t.d >= $1 group by t.market_id, t.d`, [from]);
  }

  /** Ngày sớm nhất có tỷ giá. */
  async firstRate(): Promise<string | null> { return (await this.db.query<{ d: string | null }>('select min(d)::text as d from rate'))[0]?.d || null; }

  /** Phiên bản kế hoạch từ năm fromYear. */
  plans(fromYear: number) {
    return this.db.query(`select id, market_id, year, v, eff::text as eff, vals, buy, sell, base, name, note, by_name, draft, created_at from plan_version where year >= $1 order by market_id, year, v`, [fromYear]);
  }

  /** Một câu không tham số (một lượt đi về): dự báo đã chốt, cảnh báo, vết sửa, lượt chạy dự báo, mốc dữ liệu. */
  async meta() {
    return (await this.db.query(`select
      (select coalesce(json_agg(x order by x.v), '[]') from (select v, at::text as at, by_name, how, vals from forecast_version) x) as fcv,
      (select coalesce(json_agg(x order by x.created_at desc), '[]') from (select id, market_id, kind, d::text as d, level, title, detail, action, open, created_at, closed_at, closed_note from alert
         where open or created_at > now() - interval '30 days' order by created_at desc limit 300) x) as alerts,
      (select coalesce(json_agg(x order by x.at desc), '[]') from (select id, at, user_name, market_id, kind, d::text as d, old_buy, old_sell, old_mid, new_buy, new_sell, new_mid, reason from rate_edit order by at desc limit 200) x) as edits,
      (select coalesce(json_agg(x order by x.at desc), '[]') from (select id, at, user_name, ms, scope, horizon from forecast_run order by at desc limit 20) x) as runs,
      (select coalesce(json_object_agg(market_id, d), '{}') from (select market_id, min(d)::text as d from rate where flag = 'auto' group by market_id) x) as first_auto,
      (select max(at) from import_batch) as last_import,
      (select min(d)::text from rate) as first_rate`))[0];
  }
}
