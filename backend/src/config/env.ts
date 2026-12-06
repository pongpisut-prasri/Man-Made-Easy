import { z } from 'zod';

// Load .env for local runs only; real env vars always win. Tests inject env via vitest.config.ts.
if (process.env.NODE_ENV !== 'test') {
  try { process.loadEnvFile(); } catch { /* no .env file */ }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 chars'),
  JWT_ACCESS_TTL: z.string().regex(/^\d+[smhd]$/, 'e.g. 15m').default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  DATA_ENCRYPTION_KEY: z.string().refine((s) => Buffer.from(s, 'base64').length === 32, 'must be 32 bytes, base64'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  LYFTA_KEY_ENCRYPTION_SECRET: z.string().min(32, 'must be at least 32 chars').or(z.literal('')).default(''), // empty = key storage disabled
  CORS_ORIGINS: z.string().default('').transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
}).refine((e) => e.NODE_ENV === 'test' || e.GOOGLE_CLIENT_ID !== '', {
  path: ['GOOGLE_CLIENT_ID'],
  message: 'required outside tests',
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names and messages only; never print values.
  const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  console.error(`Invalid environment: ${msg}`);
  process.exit(1);
}

export const config = parsed.data;
