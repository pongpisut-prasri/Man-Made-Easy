import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';

const PREFIX = `thtest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const app = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });
const T = '/api/v1/me/theme';

async function newUser() {
  const r = await request(app).post('/api/v1/auth/register').send({ email: `${PREFIX}${++n}@example.test`, password: 'password-123' });
  return `Bearer ${r.body.data.accessToken as string}`;
}
const put = (auth: string, theme: unknown) => request(app).put(T).set('Authorization', auth).send({ theme });
const get = (auth: string) => request(app).get(T).set('Authorization', auth);

let A: string;
let B: string;
beforeAll(async () => { A = await newUser(); B = await newUser(); });
afterAll(async () => {
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

describe('theme', () => {
  it('GET is null for a new user', async () => {
    const r = await get(A);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ data: { theme: null } });
  });

  it('PUT then GET returns the value (trimmed)', async () => {
    const p = await put(A, '  dark-2_x ');
    expect(p.status).toBe(200);
    expect(p.body).toEqual({ data: { theme: 'dark-2_x' } });
    expect((await get(A)).body).toEqual({ data: { theme: 'dark-2_x' } });
  });

  it('is per-user', async () => {
    expect((await get(B)).body).toEqual({ data: { theme: null } });
  });

  it.each([['empty', ''], ['blank', '   '], ['too long', 'a'.repeat(51)], ['bad chars', 'dark theme!'], ['leading dash', '-dark'], ['non-string', 5]])(
    'rejects %s with 422 and keeps the old value', async (_n, v) => {
      const r = await put(A, v);
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
      expect((await get(A)).body.data.theme).toBe('dark-2_x');
    });

  it('accepts exactly 50 chars', async () => {
    expect((await put(A, 'a'.repeat(50))).status).toBe(200);
  });

  it('401 without a token', async () => {
    expect((await request(app).get(T)).status).toBe(401);
    expect((await request(app).put(T).send({ theme: 'dark' })).status).toBe(401);
  });
});
