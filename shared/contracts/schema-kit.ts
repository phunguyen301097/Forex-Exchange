// Bộ dựng schema zod dùng chung cho đầu vào API (máy chủ kiểm tra; giao diện có thể dùng lại để kiểm tra trước khi gửi).
// Câu báo lỗi giữ đúng nguyên văn như trước khi chuyển sang zod: lỗi đầu tiên được trả về 400.
import { z } from 'zod';

export const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Trường "giữ nguyên nếu không gửi": null/undefined → undefined; có gửi thì kiểm tra và chuẩn hoá. */
const check = <T>(fn: (v: unknown) => T | undefined, message: string) =>
  z.unknown().transform((v, ctx): T | undefined => {
    if (v == null) return undefined;
    const out = fn(v);
    if (out === undefined) { ctx.addIssue({ code: 'custom', message }); return z.NEVER; }
    return out;
  }).optional();
export const optInt = (a: number, b: number, name: string) =>
  check(v => { const n = Number(v); return Number.isInteger(n) && n >= a && n <= b ? n : undefined; }, `${name} phải là số nguyên từ ${a} đến ${b}`);
export const optNum = (a: number, b: number, name: string) =>
  check(v => { const n = Number(v); return Number.isFinite(n) && n >= a && n <= b ? n : undefined; }, `${name} phải trong khoảng ${a} – ${b}`);
export const optMatch = (re: RegExp, message: string) => check(v => (typeof v === 'string' && re.test(v) ? v : undefined), message);

/** Đối tượng lồng: gửi sai kiểu (không phải object) thì coi như gửi {}; không gửi thì undefined (giữ nguyên). */
export const looseObject = <S extends z.ZodRawShape>(shape: S) => {
  const inner = z.object(shape);
  return z.unknown().transform((v, ctx): z.output<typeof inner> => {
    const r = inner.safeParse(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    if (r.success) return r.data;
    for (const i of r.error.issues) ctx.addIssue({ code: 'custom', message: i.message });
    return z.NEVER;
  }).optional();
};

/** Thân yêu cầu dạng object: thiếu hoặc sai kiểu coi như {} (khoá thiếu vẫn đi qua schema con, để báo đúng câu nghiệp vụ). */
export const body = <S extends z.ZodRawShape>(shape: S) =>
  z.preprocess(v => {
    const o: Record<string, unknown> = v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as object) } : {};
    for (const k of Object.keys(shape)) if (!(k in o)) o[k] = undefined;
    return o;
  }, z.object(shape));

/** Số dương bắt buộc (giá mua, bán, kế hoạch tháng…). */
export const posNum = (name: string) =>
  z.unknown().transform((v, ctx) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) { ctx.addIssue({ code: 'custom', message: `${name} phải là số dương` }); return z.NEVER; } return n; });

/** Chuỗi tự do như String(v || def): cắt khoảng trắng (trim) và giới hạn độ dài (max) nếu cần. */
export const str = ({ trim = false, max, def = '' }: { trim?: boolean; max?: number; def?: string } = {}) =>
  z.unknown().transform(v => { let s = String(v || def); if (trim) s = s.trim(); return max ? s.slice(0, max) : s; });
/** Chuỗi tuỳ chọn: không gửi (null/undefined) → undefined, giữ nguyên giá trị cũ. */
export const optStr = ({ trim = false, max }: { trim?: boolean; max?: number } = {}) =>
  z.unknown().transform(v => { if (v == null) return undefined; let s = String(v); if (trim) s = s.trim(); return max ? s.slice(0, max) : s; });
/** Chuỗi bắt buộc khác rỗng sau khi cắt khoảng trắng (tối thiểu min ký tự). */
export const required = (message: string, min = 1) => str({ trim: true }).refine(s => s.length >= min, { message });
/** Cờ đúng/sai theo kiểu JavaScript (!!v), như bản trước. */
export const flag = z.unknown().transform(v => !!v);
/** Cờ tuỳ chọn: không gửi → undefined (giữ nguyên). */
export const optFlag = z.unknown().transform(v => (v == null ? undefined : !!v));
/** Chuỗi khớp mẫu, bắt buộc. */
export const match = (re: RegExp, message: string) => z.unknown().transform((v, ctx) => {
  if (typeof v === 'string' && re.test(v)) return v;
  ctx.addIssue({ code: 'custom', message }); return z.NEVER;
});
/** Số nguyên trong khoảng như Math.min(max, Math.max(min, parseInt(v) || def)) (tham số truy vấn days, size, page…). */
export const intOr = (def: number, min: number, max = Infinity) =>
  z.unknown().transform(v => Math.min(max, Math.max(min, parseInt(String(v ?? ''), 10) || def)));
/** Số nguyên tuỳ chọn trong truy vấn: thiếu hoặc 0 → undefined (bên dùng lấy mặc định từ tham số hệ thống). */
export const optIntQuery = z.unknown().transform(v => parseInt(String(v ?? ''), 10) || undefined);
/** Báo lỗi trong transform: thêm câu báo rồi dừng. */
export const fail = (ctx: z.RefinementCtx, message: string): never => { ctx.addIssue({ code: 'custom', message }); return z.NEVER; };
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Mã số trong đường dẫn (users/:id…). */
export const idParam = z.unknown().transform((v, ctx) => {
  const n = Number(v);
  if (Number.isInteger(n) && n > 0) return n;
  ctx.addIssue({ code: 'custom', message: 'Mã không hợp lệ' }); return z.NEVER;
});
