import { z } from 'zod';
export const shortIdSchema = z.string().regex(/^[a-f0-9]{24}$/);
export const adminShortsQuery = z.object({ cursor: shortIdSchema.optional(), q: z.string().trim().max(120).default(''), limit: z.coerce.number().int().min(1).max(24).default(12) }).strict();
export const editShortSchema = z.object({ title: z.string().trim().min(1).max(200), description: z.string().trim().max(10000), movieId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
export function parseAdminShort<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw Object.assign(new Error('Shorts ma’lumotlari noto‘g‘ri'), { status: 400 });
  return parsed.data;
}
