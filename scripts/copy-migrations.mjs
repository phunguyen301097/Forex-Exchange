// Sau khi tsc biên dịch máy chủ vào build/, chép các tệp migration SQL sang cạnh module migrator đã biên dịch.
import { cpSync, mkdirSync } from 'node:fs';
const from = 'server/kernel/db/migrations', to = 'build/server/kernel/db/migrations';
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log('Đã chép migration vào', to);
