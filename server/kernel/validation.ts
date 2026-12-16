// Kiểm tra dữ liệu vào bằng schema zod. Lỗi đầu tiên trả về 400 với đúng câu báo nghiệp vụ khai báo trong schema.
// Schema đầu vào của từng API khai báo ở shared/contracts/inputs.ts; route (tầng http) gọi parse trước khi gọi use case.
import type { z } from 'zod';
import { bad } from './http/errors.js';

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input ?? {});
  if (r.success) return r.data;
  throw bad(r.error.issues[0]?.message || 'Dữ liệu không hợp lệ');
}
export { optInt, optNum, optMatch, looseObject, posNum } from '../../shared/contracts/schema-kit.js';
