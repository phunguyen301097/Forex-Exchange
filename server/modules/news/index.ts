// Module Tin tức (G5.5): bot đọc GDELT và RSS trang NHTW, lưu tin mới (trùng địa chỉ thì bỏ qua); trang Tin tức đọc lại.
import type { Executor } from '../../kernel/db/database.js';
import { NewsRepository } from './infrastructure/news.repository.js';
import { NewsCommands, type NewsRunOptions } from './application/commands.js';
import { NewsQueries } from './application/queries.js';
import { newsRoutes } from './http/routes.js';
import type { NewsDeps } from './application/ports.js';

export type { BotRunLog, NewsReader } from './application/ports.js';
export type { NewsRunOptions } from './application/commands.js';

export function createNewsModule(deps: NewsDeps & { db: Executor }) {
  const repo = new NewsRepository(deps.db);
  const commands = new NewsCommands(repo, deps);
  const queries = new NewsQueries(repo, deps);
  return { run: (o?: NewsRunOptions) => commands.run(o), routes: newsRoutes(queries), list: (hours?: number) => queries.list(hours) };
}
