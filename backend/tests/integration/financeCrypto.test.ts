import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { encryptLegacyFinance } from '../../src/db/encryptFinance.js';
import { pool } from '../../src/db/pool.js';
import { decryptField, encryptField } from '../../src/utils/fieldCrypto.js';

const PREFIX = `fctest_${randomBytes(6).toString('hex')}_`;
const app = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

describe('finance encryption', () => {
  it('round-trips, uses a fresh iv, rejects wrong owner and tampering', () => {
    const a = encryptField('123.45', 'u1:amount');
    expect(decryptField(a, 'u1:amount')).toBe('123.45');
    expect(encryptField('123.45', 'u1:amount')).not.toBe(a);
    expect(() => decryptField(a, 'u2:amount')).toThrow();
    const b = Buffer.from(a.slice(3), 'base64');
    b[b.length - 1] ^= 1;
    expect(() => decryptField(`v1:${b.toString('base64')}`, 'u1:amount')).toThrow();
  });

  it('DB holds no plaintext; legacy rows still read, add up, and can be encrypted', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({ email: `${PREFIX}1@example.test`, password: 'password-123' });
    const auth = `Bearer ${reg.body.data.accessToken as string}`;
    const userId = reg.body.data.user.id as string;
    const get = async (path: string) => (await request(app).get(`/api/v1/finance${path}`).set('Authorization', auth)).body.data;

    const made = await request(app).post('/api/v1/finance/extra-expenses').set('Authorization', auth)
      .send({ name: 'Coffee', date: '2026-12-01', amount: '10.10' });
    expect(made.status).toBe(201);
    const raw = () => pool.query('SELECT name, amount, name_enc, amount_enc FROM extra_expenses WHERE user_id = $1', [userId]);
    expect((await raw()).rows[0]).toMatchObject({ name: null, amount: null });
    expect((await raw()).rows[0].name_enc).toMatch(/^v1:/);

    await pool.query(`INSERT INTO extra_expenses (id, user_id, name, spent_on, amount) VALUES ($1, $2, 'coffee', DATE '2026-12-02', 0.20)`, [randomUUID(), userId]);
    for (let pass = 0; pass < 2; pass++) {
      expect((await get('/extra-expenses?month=2026-12')).total).toBe('10.30');
      expect((await get('/charts/extra-by-name?month=2026-12')).items).toMatchObject([{ label: 'coffee', total: '10.30', count: 2 }]);
      if (pass === 0) expect(await encryptLegacyFinance(userId)).toBe(1);
    }
    expect((await raw()).rows.every((r) => r.name === null && r.amount === null)).toBe(true);
  });
});
