import type { Executor } from '../../../kernel/db/database.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import { DEFAULT_PARAMS, DEFAULT_THR, mergeSettings } from '../domain/defaults.js';

export class SettingsRepository {
  constructor(private readonly db: Executor) {}

  async load(ex: Executor = this.db): Promise<Settings> {
    const rows = await ex.query<{ key: string; value: unknown }>(`select key, value from setting where key in ('params', 'thr')`);
    return mergeSettings(Object.fromEntries(rows.map(r => [r.key, r.value])));
  }

  async save(key: 'params' | 'thr', value: unknown, userId: number) {
    await this.db.query(`insert into setting(key, value, updated_by, updated_at) values ($1, $2::text::jsonb, $3, now())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [key, JSON.stringify(value), userId]);
  }

  /** Dữ liệu khởi tạo: chỉ chèn khi chưa có, không ghi đè chỉnh sửa của Quản trị. */
  async seedDefaults(ex: Executor) {
    await ex.query(`insert into setting(key, value) values ('params', $1::text::jsonb) on conflict (key) do nothing`, [JSON.stringify(DEFAULT_PARAMS)]);
    await ex.query(`insert into setting(key, value) values ('thr', $1::text::jsonb) on conflict (key) do nothing`, [JSON.stringify(DEFAULT_THR)]);
  }
}
