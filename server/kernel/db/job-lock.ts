// Khoá chống chạy trùng giữa nhiều hàm serverless (bảng job_lock): ai giành được khoá mới chạy, khoá tự hết hạn sau số phút cho trước.
import type { Executor } from './database.js';

export class JobLock {
  constructor(private readonly db: Executor) {}
  async run<T>(name: string, minutes: number, fn: () => Promise<T>): Promise<T | { skipped: string }> {
    const got = await this.db.query(`insert into job_lock(name, until) values ($1, now() + ($2 || ' minutes')::interval)
    on conflict (name) do update set until = excluded.until where job_lock.until < now() returning name`, [name, String(minutes)]);
    if (!got.length) return { skipped: 'đang có lượt khác chạy' };
    try {
      return await fn();
    } finally {
      await this.db.query(`update job_lock set until = now() where name = $1`, [name]);
    }
  }
}
