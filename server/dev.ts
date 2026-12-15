// Máy chủ chạy thử trên máy cá nhân: phục vụ /api/* bằng cùng mã với Vercel, dữ liệu PGlite lưu ở .data/.
// Vite (npm run dev) chuyển tiếp /api tới đây.
import http from 'node:http';
import { handle } from './main/http-app.js';

const port = Number(process.env.API_PORT || 3001);
http.createServer((req, res) => handle(req, res)).listen(port, () => console.log(`API chạy thử ở http://localhost:${port}/api`));
