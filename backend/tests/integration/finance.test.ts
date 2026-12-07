import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';

const PREFIX = `fitest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const app = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });
const api = () => request(app);
const B = '/api/v1/finance';

async function newUser() {
  const r = await api().post('/api/v1/auth/register').send({ email: `${PREFIX}${++n}@example.test`, password: 'password-123' });
  return `Bearer ${r.body.data.accessToken as string}`;
}
const call = (m: 'get' | 'post' | 'patch' | 'delete', auth: string | null, path: string, body?: object) => {
  let t = api()[m](`${B}${path}`);
  if (auth) t = t.set('Authorization', auth);
  return body ? t.send(body) : t;
};

let A: string;
let Bu: string;
beforeAll(async () => { A = await newUser(); Bu = await newUser(); });
afterAll(async () => {
  // Only this run's users (unique email prefix); cascades to all finance rows.
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

const cats = async (auth: string) => (await call('get', auth, '/categories')).body.data.items as { id: string; name: string; usageCount: number }[];

describe('auth and ownership', () => {
  it('every endpoint needs a token', async () => {
    const paths = ['/categories', '/fixed-costs', '/extra-expenses', '/charts/spending-by-category', '/charts/extra-by-name'];
    for (const p of paths) expect((await call('get', null, p)).status).toBe(401);
    expect((await call('get', 'Bearer forged.token.value', '/categories')).status).toBe(401);
    expect((await call('post', null, '/fixed-costs', {})).status).toBe(401);
    expect((await call('delete', null, '/categories/00000000-0000-4000-8000-000000000000')).status).toBe(401);
  });

  it('user B cannot see or change user A rows; foreign categoryId -> 422; bad id -> 404', async () => {
    const fc = await call('post', A, '/fixed-costs', { name: 'rent', dayOfMonth: 5, amount: 100 });
    expect(fc.status).toBe(201);
    const id = fc.body.data.id as string;
    expect((await call('get', Bu, '/fixed-costs')).body.data.items.map((i: { id: string }) => i.id)).not.toContain(id);
    expect((await call('patch', Bu, `/fixed-costs/${id}`, { name: 'x' })).status).toBe(404);
    expect((await call('delete', Bu, `/fixed-costs/${id}`)).status).toBe(404);
    expect((await call('get', A, '/fixed-costs')).body.data.items.find((i: { id: string }) => i.id === id).name).toBe('rent');
    const aCat = (await cats(A))[0].id;
    expect((await call('patch', Bu, `/categories/${aCat}`, { name: 'zz' })).status).toBe(404);
    const r = await call('post', Bu, '/extra-expenses', { name: 'e', date: '2026-12-05', amount: 1, categoryId: aCat });
    expect(r.status).toBe(422);
    expect(r.body.error.details[0].field).toBe('categoryId');
    expect((await call('patch', Bu, '/categories/not-a-uuid', { name: 'x' })).status).toBe(404);
    expect((await call('post', A, '/fixed-costs', { name: 'a', dayOfMonth: 1, amount: 1, userId: 'x' })).status).toBe(422);
    expect((await call('patch', A, `/fixed-costs/${id}`, {})).status).toBe(422);
  });
});

describe('categories', () => {
  it('seeds the defaults once (parallel safe), no re-seed after delete, case-insensitive duplicate', async () => {
    const u = await newUser();
    const rs = await Promise.all(Array.from({ length: 10 }, () => call('get', u, '/categories')));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const items = await cats(u);
    expect(items.map((c) => c.name)).toEqual(['ที่อยู่อาศัย', 'อาหารและเครื่องดื่ม', 'ช้อปปิ้ง', 'เดินทาง', 'บันเทิง', 'สุขภาพ', 'Subscription', 'NMIXX']);
    const dup = await call('post', u, '/categories', { name: ' TestCat ' });
    expect(dup.status).toBe(201);
    expect((await call('post', u, '/categories', { name: 'testcat' })).status).toBe(409);
    expect((await call('post', u, '/categories', { name: 'testcat' })).body.error.code).toBe('CATEGORY_NAME_TAKEN');
    expect((await call('post', u, '/categories', { name: 'x'.repeat(41) })).status).toBe(422);
    expect((await call('post', u, '/categories', { name: 'ok', colorKey: 'BAD KEY' })).status).toBe(422);
    const patched = await call('patch', u, `/categories/${dup.body.data.id}`, { colorKey: 'c9' });
    expect(patched.body.data.colorKey).toBe('c9');
    expect((await call('patch', u, `/categories/${dup.body.data.id}`, { colorKey: null })).body.data.colorKey).toBeNull();
    for (const c of await cats(u)) expect((await call('delete', u, `/categories/${c.id}`)).status).toBe(204);
    expect(await cats(u)).toEqual([]);
  });

  it('deleting a used category nulls usages and they chart as uncategorized', async () => {
    const u = await newUser();
    const cat = (await call('post', u, '/categories', { name: 'tmp' })).body.data.id as string;
    const fc = await call('post', u, '/fixed-costs', { name: 'f', dayOfMonth: 1, amount: '10.50', categoryId: cat });
    await call('post', u, '/extra-expenses', { name: 'e', date: '2026-12-02', amount: 4.5, categoryId: cat });
    expect((await cats(u)).find((c) => c.id === cat)!.usageCount).toBe(2);
    expect((await call('delete', u, `/categories/${cat}`)).status).toBe(204);
    const list = await call('get', u, '/fixed-costs?month=2026-12');
    expect(list.body.data.items.find((i: { id: string }) => i.id === fc.body.data.id).categoryId).toBeNull();
    const chart = await call('get', u, '/charts/spending-by-category?month=2026-12');
    expect(chart.body.data.items).toEqual([expect.objectContaining({ category: 'ไม่ระบุหมวด', total: '15.00', percent: 100, isUncategorized: true })]);
  });
});

describe('fixed costs', () => {
  it('validation matrix', async () => {
    const ok = (o: object) => call('post', A, '/fixed-costs', { name: 'n', dayOfMonth: 1, amount: 1, ...o });
    for (const bad of [
      { name: 'x'.repeat(61) }, { name: '   ' }, { dayOfMonth: 0 }, { dayOfMonth: 32 }, { dayOfMonth: 1.5 }, { dayOfMonth: '5' },
      { amount: -1 }, { amount: 1.234 }, { amount: 'abc' }, { amount: 1e21 }, { amount: 1e12 }, { amount: '1e3' },
    ]) expect((await ok(bad)).status, JSON.stringify(bad)).toBe(422);
    for (const good of [{ name: 'x'.repeat(60) }, { amount: 0 }, { amount: '999999999999.99' }]) {
      expect((await ok(good)).status, JSON.stringify(good)).toBe(201);
    }
  });

  it('exact summary, pause excluded, dueDate clamped, PATCH null category', async () => {
    const u = await newUser();
    const mk = (amount: string | number, day = 31, extra: object = {}) =>
      call('post', u, '/fixed-costs', { name: 'f', dayOfMonth: day, amount, ...extra });
    const a = await mk(0.1);
    await mk(0.2);
    const paused = await mk(1000, 15, { isActive: false });
    const r = await call('get', u, '/fixed-costs?month=2026-02');
    expect(r.body.data.summary).toEqual({ monthlyTotal: '0.30', yearlyEstimate: '3.60', activeCount: 2, pausedCount: 1 });
    expect(r.body.data.items[0].dueDate).toBe('2026-02-28');
    expect(r.body.data.items[2]).toMatchObject({ id: paused.body.data.id, dueDate: '2026-02-15', isActive: false });
    expect(r.body.data.items[0].amount).toBe('0.10');
    expect((await call('patch', u, `/fixed-costs/${a.body.data.id}`, { isActive: false })).body.data.isActive).toBe(false);
    expect((await call('get', u, '/fixed-costs')).body.data.summary.monthlyTotal).toBe('0.20');
    expect((await call('get', u, '/fixed-costs?month=2026-13')).status).toBe(422);
    expect((await call('get', u, '/fixed-costs?month=abc')).status).toBe(422);
    expect((await call('delete', u, `/fixed-costs/${a.body.data.id}`)).status).toBe(204);
  });
});

describe('extra expenses', () => {
  it('month filter boundaries, order, total, validation, guard, moving months', async () => {
    const u = await newUser();
    const mk = (date: string, amount: string | number = 1, name = 'e', extra: object = {}) =>
      call('post', u, '/extra-expenses', { name, date, amount, ...extra });
    for (const d of ['2026-11-30', '2026-12-31', '2026-12-01', '2027-01-01']) expect((await mk(d)).status).toBe(201);
    const moved = (await mk('2026-12-15', '0.10')).body.data.id as string;
    await mk('2026-12-15', '0.20');
    const r = await call('get', u, '/extra-expenses?month=2026-12');
    expect(r.body.data.items.map((i: { date: string }) => i.date)).toEqual(['2026-12-01', '2026-12-15', '2026-12-15', '2026-12-31']);
    expect(r.body.data.total).toBe('2.30');
    expect(r.body.data.count).toBe(4);
    expect((await call('get', u, '/extra-expenses?month=2030-01')).body.data).toEqual({ month: '2030-01', items: [], total: '0.00', count: 0 });
    expect((await mk('2025-02-30')).status).toBe(422);
    expect((await mk('2101-01-01')).status).toBe(422);
    expect((await mk('1999-12-31')).status).toBe(422);
    expect((await mk('2026-1-1')).status).toBe(422);
    expect((await mk('2026-12-05', -5)).status).toBe(422);
    const g = await mk('2026-12-05', 1, 'e', { month: '2026-11' });
    expect(g.status).toBe(422);
    expect(g.body.error.code).toBe('DATE_NOT_IN_MONTH');
    expect((await mk('2026-12-05', 1, 'e', { month: '2026-12' })).status).toBe(201);
    const p = await call('patch', u, `/extra-expenses/${moved}`, { date: '2026-10-01' });
    expect(p.status).toBe(200);
    expect(p.body.data.date).toBe('2026-10-01');
    expect((await call('get', u, '/extra-expenses?month=2026-12')).body.data.total).toBe('3.20'); // 2.30 + guard-ok row - moved 0.10
    expect((await call('patch', u, `/extra-expenses/${moved}`, { date: '2026-10-02', month: '2026-11' })).body.error.code).toBe('DATE_NOT_IN_MONTH');
  });
});

describe('charts', () => {
  it('spending by category: fixed (active) + month extras, percent sums to 100.0, money as strings', async () => {
    const u = await newUser();
    const [c1, c2, c3] = (await cats(u)).map((c) => c.id);
    for (const [cat, amt] of [[c1, 100], [c2, 100], [c3, 100]] as const) await call('post', u, '/fixed-costs', { name: 'f', dayOfMonth: 1, amount: amt, categoryId: cat });
    await call('post', u, '/fixed-costs', { name: 'paused', dayOfMonth: 1, amount: 999, isActive: false });
    await call('post', u, '/extra-expenses', { name: 'other month', date: '2026-11-30', amount: 500 });
    const r = (await call('get', u, '/charts/spending-by-category?month=2026-12')).body.data;
    expect(r.total).toBe('300.00');
    expect(r.items.map((i: { percent: number }) => i.percent).sort()).toEqual([33.3, 33.3, 33.4]);
    expect(r.top).toMatchObject({ category: r.items[0].category, total: '100.00' });
    expect(typeof r.items[0].total).toBe('string');
    const empty = (await call('get', await newUser(), '/charts/spending-by-category?month=2026-12')).body.data;
    expect(empty).toEqual({ month: '2026-12', total: '0.00', items: [], top: null });
  });

  it('extra by name: merges spellings, top 5 + other, groupBy=category, exactly 6 has no other', async () => {
    const u = await newUser();
    const add = (name: string, amount: number) => call('post', u, '/extra-expenses', { name, date: '2026-12-10', amount });
    await add('กาแฟ', 10); await add('กาแฟ ', 10); await add('Coffee', 5); await add('coffee', 5);
    for (const [i, nm] of ['b', 'c', 'd', 'e'].entries()) await add(nm, 8 - i);
    let r = (await call('get', u, '/charts/extra-by-name?month=2026-12')).body.data;
    expect(r.items).toHaveLength(6);
    expect(r.items.some((i: { isOther: boolean }) => i.isOther)).toBe(false);
    expect(r.items[0]).toMatchObject({ label: 'กาแฟ', total: '20.00', count: 2 });
    await add('f', 1);
    r = (await call('get', u, '/charts/extra-by-name?month=2026-12')).body.data;
    expect(r.items).toHaveLength(6);
    expect(r.items[5]).toMatchObject({ label: 'อื่นๆ', isOther: true, key: null, count: 2, total: '6.00' });
    expect(Math.round(r.items.reduce((a: number, i: { percent: number }) => a + i.percent, 0) * 10)).toBe(1000);
    const byCat = (await call('get', u, '/charts/extra-by-name?month=2026-12&groupBy=category')).body.data;
    expect(byCat.items).toEqual([expect.objectContaining({ label: 'ไม่ระบุหมวด', percent: 100 })]);
    expect((await call('get', u, '/charts/extra-by-name?groupBy=zzz')).status).toBe(422);
  });

  it('1000 x 0.01 sums to exactly 10.00', async () => {
    const u = await newUser();
    const uid = (await api().get('/api/v1/me').set('Authorization', u)).body.data.user.id as string;
    await pool.query(
      `INSERT INTO extra_expenses (id, user_id, name, spent_on, amount) SELECT gen_random_uuid(), $1, 'p', DATE '2026-12-05', 0.01 FROM generate_series(1, 1000)`,
      [uid],
    );
    expect((await call('get', u, '/extra-expenses?month=2026-12')).body.data.total).toBe('10.00');
    expect((await call('post', u, '/extra-expenses', { name: 'x', date: '2026-12-06', amount: 1 })).body.error.code).toBe('LIMIT_REACHED');
  });
});
