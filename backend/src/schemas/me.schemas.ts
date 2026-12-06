import { z } from 'zod';

// Name only; no hardcoded theme list (the frontend owns the set of themes).
export const themeInput = z.strictObject({
  theme: z.string().trim().min(1).max(50).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'must contain only letters, digits, _ and -'),
});
