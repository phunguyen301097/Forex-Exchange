// Kiểm tra dữ liệu vào bằng schema zod. Lỗi đầu tiên trả về 400 với đúng câu báo nghiệp vụ khai báo trong schema.
import type { z } from 'zod';
import { bad } from './http/errors.js';

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input ?? {});
  if (r.success) return r.data;
  throw bad(r.error.issues[0]?.message || 'Dữ liệu không hợp lệ');
}

// Trường "giữ nguyên nếu không gửi": null/undefined → undefined; có gửi thì kiểm tra và chuẩn hoá.
// Câu báo lỗi giữ đúng như trước khi chuyển sang zod.
import { z as zod } from 'zod';
const check = <T>(fn: (v: unknown) => T | undefined, message: string) =>
  zod.unknown().transform((v, ctx): T | undefined => {
    if (v == null) return undefined;
    const out = fn(v);
    if (out === undefined) { ctx.addIssue({ code: 'custom', message }); return zod.NEVER; }
    return out;
  }).optional();
export const optInt = (a: number, b: number, name: string) =>
  check(v => { const n = Number(v); return Number.isInteger(n) && n >= a && n <= b ? n : undefined; }, `${name} phải là số nguyên từ ${a} đến ${b}`);
export const optNum = (a: number, b: number, name: string) =>
  check(v => { const n = Number(v); return Number.isFinite(n) && n >= a && n <= b ? n : undefined; }, `${name} phải trong khoảng ${a} – ${b}`);
export const optMatch = (re: RegExp, message: string) => check(v => (typeof v === 'string' && re.test(v) ? v : undefined), message);
/** Đối tượng lồng: gửi sai kiểu (không phải object) thì coi như gửi {}; không gửi thì undefined (giữ nguyên). */
export const looseObject = <S extends zod.ZodRawShape>(shape: S) => {
  const inner = zod.object(shape);
  return zod.unknown().transform((v, ctx): zod.output<typeof inner> => {
    const r = inner.safeParse(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    if (r.success) return r.data;
    for (const i of r.error.issues) ctx.addIssue({ code: 'custom', message: i.message });
    return zod.NEVER;
  }).optional();
};
/** Số dương bắt buộc (giá mua, bán, kế hoạch tháng…). */
export const posNum = (name: string) =>
  zod.unknown().transform((v, ctx) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) { ctx.addIssue({ code: 'custom', message: `${name} phải là số dương` }); return zod.NEVER; } return n; });
