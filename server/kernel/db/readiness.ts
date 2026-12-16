// Kiểm tra nhanh lúc khởi động bằng MỘT câu: đã đủ migration, đã có danh mục, tham số, tài khoản quản trị chưa.
import type { Executor } from './database.js';
import { one } from './database.js';

export interface ReadinessState { done: Set<string>; seeded: boolean; settings: number; admin: boolean }

export async function readiness(db: Executor): Promise<ReadinessState> {
  const r = (await one(db, `select (select coalesce(json_agg(name), '[]') from schema_migration) as done,
    exists(select 1 from market) as seeded, (select count(*)::int from setting where key in ('params', 'thr')) as settings,
    exists(select 1 from app_user where role = 'admin') as admin`))!;
  return { done: new Set<string>(typeof r.done === 'string' ? JSON.parse(r.done) : r.done), seeded: r.seeded, settings: r.settings, admin: r.admin };
}
