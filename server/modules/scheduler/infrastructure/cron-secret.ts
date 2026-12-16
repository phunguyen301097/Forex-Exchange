// Khoá gọi lịch chạy: /api/cron/tick chỉ nhận yêu cầu kèm "Authorization: Bearer <CRON_SECRET>" (biến môi trường, không nằm trong mã).
import { timingSafeEqual } from 'node:crypto';
import { HttpError } from '../../../kernel/http/errors.js';
import type { Req } from '../../../kernel/http/router.js';

export function checkCronSecret(req: Req) {
  const want = process.env.CRON_SECRET || '';
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!want || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new HttpError(401, 'Sai khoá gọi lịch chạy');
}
