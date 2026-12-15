// Lệnh quản trị chạy từ máy: npm run db:migrate | npm run bot:tick
import { container } from './main/container.js';

const app = container();
const cmd = process.argv[2];
await app.migrator.migrate();
await app.seed();
if (cmd === 'tick') console.log(JSON.stringify(await app.scheduler.tick({ trigger: 'cli' }), null, 2));
else console.log('Đã cập nhật lược đồ cơ sở dữ liệu');
await app.db.end();
