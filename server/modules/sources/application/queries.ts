// Query của module nguồn: danh sách nguồn (Quản trị), kết quả đọc gần đây, số bot đọc được cho đối chiếu chạy song song.
import type { SourceRepository } from '../infrastructure/source.repository.js';
import { readerList } from '../infrastructure/rate-readers.js';

export class SourceQueries {
  constructor(private readonly repo: SourceRepository) {}
  list() { return this.repo.listForAdmin(); }
  readers() { return readerList(); }
  results(days: number, source: string | null) { return this.repo.results(days, source); }
}
