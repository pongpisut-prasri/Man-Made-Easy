import { z } from 'zod';

const noControl = (s: string) => !/[\u0000-\u001f\u007f]/.test(s);
const text = (max: number) =>
  z.string().trim().refine((s) => { const n = [...s].length; return n >= 1 && n <= max; }, `must be 1-${max} characters`)
    .refine(noControl, 'control characters are not allowed');

// JSON number or decimal string; judged on its text form so no float parsing is involved.
const amount = z.union([z.number(), z.string()])
  .transform((v) => (typeof v === 'number' ? String(v) : v))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be >= 0 with at most 2 decimals (max 999999999999.99)'));

const colorKey = z.string().regex(/^[a-z0-9_-]{1,20}$/);
const categoryId = z.uuid().nullable();
const month = z.string().regex(/^(20\d\d|2100)-(0[1-9]|1[0-2])$/, 'must be YYYY-MM (2000-2100)');
const date = z.iso.date().refine((d) => d >= '2000-01-01' && d <= '2100-12-31', 'year must be 2000-2100');

const atLeastOne = (b: object) => Object.keys(b).length > 0;
const oneMsg = { message: 'at least one field is required' };

export const categoryCreate = z.strictObject({ name: text(40), colorKey: colorKey.nullish() });
export const categoryPatch = z.strictObject({ name: text(40).optional(), colorKey: colorKey.nullable().optional() }).refine(atLeastOne, oneMsg);

const fixedShape = { name: text(60), dayOfMonth: z.number().int().min(1).max(31), amount, categoryId: categoryId.optional(), isActive: z.boolean() };
export const fixedCreate = z.strictObject({ ...fixedShape, isActive: fixedShape.isActive.optional() });
export const fixedPatch = z.strictObject(fixedShape).partial().refine(atLeastOne, oneMsg);

const extraShape = { name: text(60), date, amount, categoryId: categoryId.optional(), month };
export const extraCreate = z.strictObject({ ...extraShape, month: month.optional() });
export const extraPatch = z.strictObject(extraShape).partial().refine(atLeastOne, oneMsg);

export const monthQuery = z.object({ month: month.optional() });
export const extraChartQuery = z.object({ month: month.optional(), groupBy: z.enum(['name', 'category']).default('name') });

export type CategoryCreate = z.infer<typeof categoryCreate>;
export type CategoryPatch = z.infer<typeof categoryPatch>;
export type FixedCreate = z.infer<typeof fixedCreate>;
export type FixedPatch = z.infer<typeof fixedPatch>;
export type ExtraCreate = z.infer<typeof extraCreate>;
export type ExtraPatch = z.infer<typeof extraPatch>;
