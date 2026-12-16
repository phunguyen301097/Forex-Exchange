// Query của module tham số: tham số và ngưỡng hiện hành (đã gộp mặc định).
import type { Executor } from '../../../kernel/db/database.js';
import type { Settings } from '../../../../shared/contracts/settings.js';
import type { SettingsRepository } from '../infrastructure/settings.repository.js';

export class SettingsQueries {
  constructor(private readonly repo: SettingsRepository) {}
  /** ex: đọc trong giao dịch đang mở (bộ nghe sự kiện), tránh chờ kết nối thứ hai. */
  get(ex?: Executor): Promise<Settings> { return this.repo.load(ex); }
}
