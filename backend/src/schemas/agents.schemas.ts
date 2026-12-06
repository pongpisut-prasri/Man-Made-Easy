import { z } from 'zod';

export const SECTION_TYPES = ['Role', 'Purpose', 'Description', 'Rules', 'Verification', 'Steps', 'Examples', 'Notes'] as const;

// Allowed control chars in description: TAB, LF, CR only. Rejected: other C0, C1 (incl. NEL), U+2028/2029, BOM.
const BAD_DESC_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029\ufeff]/;
// Node >= 20; tsconfig lib predates the typing, so cast.
const wellFormed = (s: string) => (s as string & { isWellFormed(): boolean }).isWellFormed();

const name = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/, 'must contain only a-z, 0-9 and -');
const description = z.string().trim().min(1).max(1024)
  .refine((s) => !BAD_DESC_CHARS.test(s), 'control characters are not allowed')
  .refine(wellFormed, 'invalid unicode');
const body = z.string().max(5000)
  .refine((s) => s.trim().length > 0, 'must not be blank')
  .refine((s) => !s.includes('\u0000'), 'NUL is not allowed')
  .refine(wellFormed, 'invalid unicode');
const section = z.strictObject({ type: z.enum(SECTION_TYPES), body });

const sections = z.array(section).max(8).superRefine((items, ctx) => {
  const seen = new Set<string>();
  items.forEach((s, i) => {
    if (seen.has(s.type)) ctx.addIssue({ code: 'custom', path: [i, 'type'], message: 'duplicate section type' });
    seen.add(s.type);
  });
  if (items.reduce((n, s) => n + s.body.length, 0) > 20000) {
    ctx.addIssue({ code: 'custom', message: 'total body length must be <= 20000' });
  }
});

/** Same shape for POST and PUT (full replace). */
export const agentInput = z.strictObject({ name, description, sections });
export type AgentInput = z.infer<typeof agentInput>;
export type Section = AgentInput['sections'][number];

/** GET /agents?q= : case-insensitive "contains" match on name; omitted or blank = no filter. */
export const agentListQuery = z.object({ q: z.string().trim().max(64).optional() });
