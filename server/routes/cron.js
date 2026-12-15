// Điểm gọi định kỳ cho bot. Bên gọi (GitHub Actions, lịch Vercel) phải gửi "Authorization: Bearer <CRON_SECRET>".
import { timingSafeEqual } from 'node:crypto';
import { tick } from '../jobs.js';
import { one } from '../db.js';
import { HttpError } from '../http.js';

function checkSecret(req) {
  const want = process.env.CRON_SECRET || '';
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!want || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw new HttpError(401, 'Sai khoá gọi lịch chạy');
}
async function cronTick({ req }) {
  checkSecret(req);
  const r = await tick({ trigger: 'cron' });
  return { ok: true, ...r };
}
async function health() {
  const r = await one('select now() as now');
  return { ok: true, db: !!r };
}

export default [
  ['GET', 'cron/tick', 'cron', cronTick],
  ['POST', 'cron/tick', 'cron', cronTick],
  ['GET', 'health', 'public', health],
];
