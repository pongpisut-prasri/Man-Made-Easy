import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';

// Fake env for tests only; never real secrets.
const env = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://fake:fake@localhost:5432/fake',
  JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-1234',
  JWT_ACCESS_TTL: '15m',
  REFRESH_TOKEN_TTL_DAYS: '30',
  CORS_ORIGINS: 'http://localhost:3000',
  BCRYPT_COST: '4',
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
};

// Integration tests: take DATABASE_URL (app_user) from .env; nothing else is read or exposed.
let realDbUrl = '';
try { realDbUrl = parseEnv(readFileSync('.env', 'utf8')).DATABASE_URL ?? ''; } catch { /* no .env */ }

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: { ...env, DATABASE_URL: realDbUrl || env.DATABASE_URL }, // unit tests never touch the DB
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
