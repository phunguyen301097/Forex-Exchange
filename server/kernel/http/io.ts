// Đọc thân yêu cầu và gửi phản hồi JSON, dùng chung cho hàm Vercel và máy chủ chạy thử.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError, bad } from './errors.js';

export type Req = IncomingMessage & { body?: unknown };
export type Res = Pick<ServerResponse, 'setHeader' | 'end' | 'headersSent' | 'writableEnded'> & { statusCode: number };

export async function readBody(req: Req, limit = 6 * 1024 * 1024): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    n += c.length;
    if (n > limit) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn');
    chunks.push(c);
  }
  const s = Buffer.concat(chunks).toString('utf8');
  if (!s) return {};
  try { return JSON.parse(s); } catch { throw bad('Dữ liệu gửi lên không phải JSON'); }
}

export function send(res: Res, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}
