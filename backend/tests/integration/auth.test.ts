import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import type { GoogleProfile, GoogleVerifier } from '../../src/services/google.service.js';

const PREFIX = `itest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const newEmail = () => `${PREFIX}${++n}@example.test`;
const PW = 'password-123';

// Token string -> profile; unknown token throws (as the real verifier does).
const profiles = new Map<string, GoogleProfile>();
const verifier: GoogleVerifier = {
  async verify(t) {
    const p = profiles.get(t);
    if (!p) throw new Error('invalid');
    return p;
  },
};
const gToken = (p: Partial<GoogleProfile> & { email: string }) => {
  const t = `tok_${randomBytes(6).toString('hex')}`;
  profiles.set(t, { sub: `sub_${randomBytes(6).toString('hex')}`, emailVerified: true, ...p });
  return t;
};

const app = createApp({ googleVerifier: verifier, rateLimit: false });
const api = () => request(app);
const register = (email = newEmail()) => api().post('/api/v1/auth/register').send({ email, password: PW });
const google = (idToken: string) => api().post('/api/v1/auth/google').send({ idToken });

const count = async (sql: string, p: unknown[]) => Number((await pool.query(sql, p)).rows[0].c);
const userRows = (email: string) => count('SELECT count(*) c FROM users WHERE email = $1', [email]);
const identityRows = (email: string) =>
  count('SELECT count(*) c FROM auth_identities i JOIN users u ON u.id = i.user_id WHERE u.email = $1', [email]);
const tokenRows = (email: string) =>
  count('SELECT count(*) c FROM refresh_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1', [email]);

beforeAll(async () => { await pool.query('SELECT 1'); });
afterAll(async () => {
  // Only rows created by this run (unique email prefix); cascades to identities and refresh tokens.
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

describe('register / login', () => {
  it('register ok, duplicate email -> 409 EMAIL_TAKEN, bad input -> 422', async () => {
    const email = newEmail();
    const ok = await register(email);
    expect(ok.status).toBe(201);
    expect(ok.body.data.user).toMatchObject({ email, emailVerified: false });
    expect(ok.body.data.user.passwordHash).toBeUndefined();
    expect(ok.body.data.accessToken && ok.body.data.refreshToken).toBeTruthy();
    expect((await register(email)).status).toBe(409);
    expect((await register(email)).body.error.code).toBe('EMAIL_TAKEN');
    const bad = await api().post('/api/v1/auth/register').send({ email: 'nope', password: 'short' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('login ok; wrong password / unknown email / Google-only user -> 401 INVALID_CREDENTIALS', async () => {
    const email = newEmail();
    await register(email);
    const ok = await api().post('/api/v1/auth/login').send({ email: email.toUpperCase(), password: PW });
    expect(ok.status).toBe(200);
    for (const body of [{ email, password: 'wrong-password' }, { email: newEmail(), password: PW }]) {
      const r = await api().post('/api/v1/auth/login').send(body);
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('INVALID_CREDENTIALS');
    }
    const gEmail = newEmail();
    await google(gToken({ email: gEmail }));
    const g = await api().post('/api/v1/auth/login').send({ email: gEmail, password: PW });
    expect(g.status).toBe(401);
    expect(g.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('login rate limit: repeated failures for one email -> 429', async () => {
    const limited = request(createApp({ googleVerifier: verifier })); // rate limiting on
    const email = newEmail();
    let last = 0;
    for (let i = 0; i < 6; i++) last = (await limited.post('/api/v1/auth/login').send({ email, password: 'wrong-password' })).status;
    expect(last).toBe(429);
  });
});

describe('refresh', () => {
  it('rotates the token; old token reuse -> 401 REFRESH_TOKEN_REUSED and whole family revoked', async () => {
    const t0 = (await register()).body.data.refreshToken as string;
    const r1 = await api().post('/api/v1/auth/refresh').send({ refreshToken: t0 });
    expect(r1.status).toBe(200);
    const t1 = r1.body.data.refreshToken as string;
    expect(t1).not.toBe(t0);

    const reuse = await api().post('/api/v1/auth/refresh').send({ refreshToken: t0 });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    const after = await api().post('/api/v1/auth/refresh').send({ refreshToken: t1 });
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('unknown token -> 401 INVALID_REFRESH_TOKEN; logout revokes the family', async () => {
    const bad = await api().post('/api/v1/auth/refresh').send({ refreshToken: 'nope' });
    expect(bad.body.error.code).toBe('INVALID_REFRESH_TOKEN');
    const t = (await register()).body.data.refreshToken as string;
    expect((await api().post('/api/v1/auth/logout').send({ refreshToken: t })).status).toBe(204);
    expect((await api().post('/api/v1/auth/logout').send({ refreshToken: 'nope' })).status).toBe(204);
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: t })).status).toBe(401);
  });
});

describe('/me', () => {
  it('returns the user with a valid token; 401 without, forged or malformed', async () => {
    const email = newEmail();
    const { accessToken } = (await register(email)).body.data;
    const ok = await api().get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.email).toBe(email);
    expect((await api().get('/api/v1/me')).status).toBe(401);
    expect((await api().get('/api/v1/me').set('Authorization', 'Bearer abc.def.ghi')).body.error.code).toBe('UNAUTHORIZED');
    const forged = `${accessToken.slice(0, -4)}AAAA`;
    expect((await api().get('/api/v1/me').set('Authorization', `Bearer ${forged}`)).status).toBe(401);
  });
});

describe('Google login (design section 7 cases 1-10)', () => {
  it('1. unknown email + verified Google -> 201, user verified, identity row', async () => {
    const email = newEmail();
    const r = await google(gToken({ email, name: 'G User' }));
    expect(r.status).toBe(201);
    expect(r.body.data.user).toMatchObject({ email, emailVerified: true, displayName: 'G User' });
    expect(await identityRows(email)).toBe(1);
  });

  it('2. existing identity (sub) -> 200, no new rows', async () => {
    const email = newEmail();
    const sub = `sub_${randomBytes(6).toString('hex')}`;
    const first = await google(gToken({ email, sub }));
    const again = await google(gToken({ email, sub }));
    expect(again.status).toBe(200);
    expect(again.body.data.user.id).toBe(first.body.data.user.id);
    expect(await userRows(email)).toBe(1);
    expect(await identityRows(email)).toBe(1);
  });

  it('3. unverified local email -> 409 ACCOUNT_LINK_CONFLICT, nothing linked or issued', async () => {
    const email = newEmail();
    await register(email);
    const tokensBefore = await tokenRows(email);
    const r = await google(gToken({ email }));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('ACCOUNT_LINK_CONFLICT');
    expect(JSON.stringify(r.body)).not.toMatch(/accessToken|refreshToken/);
    expect(await identityRows(email)).toBe(0);
    expect(await tokenRows(email)).toBe(tokensBefore);
  });

  it('4. verified local email -> 200, identity linked to the same user', async () => {
    const email = newEmail();
    const local = await register(email);
    await pool.query('UPDATE users SET email_verified_at = now() WHERE email = $1', [email]);
    const r = await google(gToken({ email }));
    expect(r.status).toBe(200);
    expect(r.body.data.user.id).toBe(local.body.data.user.id);
    expect(await identityRows(email)).toBe(1);
  });

  it('5. Google email_verified=false -> 403, nothing written (also with matching local email)', async () => {
    const fresh = newEmail();
    const r1 = await google(gToken({ email: fresh, emailVerified: false }));
    expect(r1.status).toBe(403);
    expect(r1.body.error.code).toBe('GOOGLE_EMAIL_NOT_VERIFIED');
    expect(await userRows(fresh)).toBe(0);

    const local = newEmail();
    await register(local);
    const r2 = await google(gToken({ email: local, emailVerified: false }));
    expect(r2.status).toBe(403);
    expect(await identityRows(local)).toBe(0);
  });

  it('6. invalid / expired / wrong-aud token (verifier throws) -> 401 INVALID_GOOGLE_TOKEN', async () => {
    const r = await google('not-a-known-token');
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('INVALID_GOOGLE_TOKEN');
  });

  it('7. pre-registration attack: Google login as victim -> 409; password login works, no identity attached', async () => {
    const victim = newEmail();
    await register(victim);
    expect((await google(gToken({ email: victim }))).status).toBe(409);
    const login = await api().post('/api/v1/auth/login').send({ email: victim, password: PW });
    expect(login.status).toBe(200);
    expect(await identityRows(victim)).toBe(0);
  });

  it('8. disabled user via existing identity -> 423', async () => {
    const email = newEmail();
    const sub = `sub_${randomBytes(6).toString('hex')}`;
    await google(gToken({ email, sub }));
    await pool.query("UPDATE users SET status = 'disabled' WHERE email = $1", [email]);
    const r = await google(gToken({ email, sub }));
    expect(r.status).toBe(423);
    expect(r.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('9. Google-created user then local register same email -> 409 EMAIL_TAKEN (password login -> 401 covered in login test)', async () => {
    const email = newEmail();
    await google(gToken({ email }));
    const r = await register(email);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('10. concurrent first logins with the same sub -> one user and one identity, no 500', async () => {
    const email = newEmail();
    const sub = `sub_${randomBytes(6).toString('hex')}`;
    const rs = await Promise.all([1, 2, 3].map(() => google(gToken({ email, sub }))));
    for (const r of rs) expect([200, 201]).toContain(r.status);
    expect(await userRows(email)).toBe(1);
    expect(await identityRows(email)).toBe(1);
  });
});
