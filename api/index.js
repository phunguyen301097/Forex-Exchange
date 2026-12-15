// Hàm Vercel duy nhất cho mọi đường dẫn /api/* (vercel.json chuyển hướng về đây), để không vượt giới hạn số hàm của gói miễn phí.
// Mã máy chủ viết bằng TypeScript ở server/, bước build (npm run build) biên dịch sang build/server.
import { waitUntil } from '@vercel/functions';
import { handle } from '../build/server/main/http-app.js';

export default function handler(req, res) {
  return handle(req, res, { waitUntil: p => waitUntil(p) });
}
