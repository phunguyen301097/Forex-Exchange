// Lệnh quản trị chạy từ máy: node server/cli.js migrate | tick
import { migrate, closeDb } from './db.js';
import { seed } from './seed.js';
import { tick } from './jobs.js';

const cmd = process.argv[2];
await migrate(); await seed();
if (cmd === 'tick') console.log(JSON.stringify(await tick({ trigger: 'cli' }), null, 2));
else console.log('Đã cập nhật lược đồ cơ sở dữ liệu');
await closeDb();
