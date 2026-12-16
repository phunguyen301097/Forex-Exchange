// Kiểm tra sống: một câu tới CSDL.
import type { Executor } from '../../../kernel/db/database.js';
import { one } from '../../../kernel/db/database.js';

export const dbAlive = async (db: Executor) => !!(await one(db, 'select now() as now'));
