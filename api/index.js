// Hàm Vercel duy nhất cho mọi đường dẫn /api/* (vercel.json chuyển hướng về đây), để không vượt giới hạn số hàm của gói miễn phí.
import { waitUntil } from '@vercel/functions';
import { handle } from '../server/app.js';

export default function handler(req, res) {
  return handle(req, res, { waitUntil: p => waitUntil(p) });
}
