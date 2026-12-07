import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';

const PREFIX = `goaltest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const app = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });
const B = '/api/v1/goals';
const ZERO = '00000000-0000-4000-8000-000000000000';

async function newUser() {
  const r = await request(app).post('/api/v1/auth/register').send({ email: `${PREFIX}${++n}@example.test`, password: 'password-123' });
  return `Bearer ${r.body.data.accessToken as string}`;
}
const call = (m: 'get' | 'post' | 'put' | 'delete', auth: string | null, path: string, body?: object) => {
  let t = request(app)[m](`${B}${path}`);
  if (auth) t = t.set('Authorization', auth);
  return body ? t.send(body) : t;
};

let A: string;
let Bu: string;
beforeAll(async () => { A = await newUser(); Bu = await newUser(); });
afterAll(async () => {
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

const steps = async (name = 'g') => (await call('post', A, '', { name, type: 'steps' })).body.data.id as string;
const add = async (gid: string, title: string, parentStepId?: string) =>
  (await call('post', A, `/${gid}/steps`, { title, parentStepId })).body.data;
const get = async (gid: string) => (await call('get', A, `/${gid}`)).body.data;

describe('goals CRUD + validation', () => {
  it('requires auth', async () => {
    expect((await call('get', null, '')).status).toBe(401);
    expect((await call('put', null, `/${ZERO}/steps/order`, { stepIds: [] })).status).toBe(401);
  });
  it('creates todo (default daily) and steps goals; rejects bad input', async () => {
    const t = await call('post', A, '', { name: 'water', type: 'todo' });
    expect(t.status).toBe(201);
    expect(t.body.data).toMatchObject({ type: 'todo', freq: 'daily', progress: { done: 0, total: 0, percent: 0 } });
    expect(t.body.data.period).toMatch(/^\d{4}-\d\d-\d\d$/);
    const s = await call('post', A, '', { name: 'trip', type: 'steps' });
    expect(s.body.data).toMatchObject({ freq: null, period: null, currentStepId: null });
    for (const bad of [{ name: '', type: 'todo' }, { name: 'x'.repeat(81), type: 'todo' }, { name: 'x', type: 'nope' },
      { name: 'x', type: 'steps', freq: 'daily' }, { name: 'x', type: 'todo', freq: 'yearly' }]) {
      expect((await call('post', A, '', bad)).status).toBe(422);
    }
  });
  it('rename; freq only for todo; delete cascades steps', async () => {
    const g = await steps('old');
    expect((await call('put', A, `/${g}`, { name: 'new' })).body.data.name).toBe('new');
    expect((await call('put', A, `/${g}`, { name: 'new', freq: 'weekly' })).status).toBe(422);
    await add(g, 's1');
    expect((await call('delete', A, `/${g}`)).status).toBe(204);
    expect((await call('get', A, `/${g}`)).status).toBe(404);
    expect((await pool.query('SELECT 1 FROM goal_steps WHERE goal_id = $1', [g])).rowCount).toBe(0);
  });
});

describe('ownership isolation', () => {
  it('other users get 404 on everything and do not see the goal in the list', async () => {
    const g = await steps('mine');
    const s = (await add(g, 'a')).steps[0].id as string;
    for (const r of [
      await call('get', Bu, `/${g}`), await call('put', Bu, `/${g}`, { name: 'x' }), await call('delete', Bu, `/${g}`),
      await call('post', Bu, `/${g}/steps`, { title: 'x' }), await call('put', Bu, `/${g}/steps/${s}`, { done: true }),
      await call('delete', Bu, `/${g}/steps/${s}`), await call('put', Bu, `/${g}/steps/order`, { stepIds: [s] }),
    ]) expect(r.status).toBe(404);
    expect((await call('get', Bu, '')).body.data).toEqual([]);
    expect((await get(g)).steps[0].done).toBe(false);
  });
});

describe('steps: parent/child sync, progress, reorder', () => {
  it('toggling a main step sets all sub-steps; sub-steps recompute the parent', async () => {
    const g = await steps();
    const p = (await add(g, 'p')).steps[0].id as string;
    await add(g, 's1', p);
    const d = await add(g, 's2', p);
    const [s1, s2] = d.steps[0].subSteps.map((x: { id: string }) => x.id);
    expect(d.steps[0].subProgress).toEqual({ done: 0, total: 2 });

    let r = (await call('put', A, `/${g}/steps/${p}`, { done: true })).body.data;
    expect(r.steps[0]).toMatchObject({ done: true, subProgress: { done: 2, total: 2 } });
    r = (await call('put', A, `/${g}/steps/${s1}`, { done: false })).body.data;
    expect(r.steps[0]).toMatchObject({ done: false, subProgress: { done: 1, total: 2 } });
    r = (await call('put', A, `/${g}/steps/${s1}`, { done: true })).body.data;
    expect(r.steps[0].done).toBe(true);
    r = (await add(g, 's3', p));
    expect(r.steps[0].done).toBe(false); // new undone sub-step reopens parent
    await call('put', A, `/${g}/steps/${p}`, { done: false });
    expect((await get(g)).steps[0].subProgress.done).toBe(0);
    // deleting the only undone sub-step recomputes; deleting all keeps the parent as is
    r = (await call('delete', A, `/${g}/steps/${s1}`)).body.data;
    await call('put', A, `/${g}/steps/${s2}`, { done: true });
    const last = (await get(g)).steps[0].subSteps.find((x: { done: boolean }) => !x.done).id;
    r = (await call('delete', A, `/${g}/steps/${last}`)).body.data;
    expect(r.steps[0]).toMatchObject({ done: true, subProgress: { done: 1, total: 1 } });
    await call('delete', A, `/${g}/steps/${s2}`);
    expect((await get(g)).steps[0]).toMatchObject({ done: true, subProgress: { total: 0 } });
  });

  it('sub-steps nest one level only; todo goals take sub-steps too', async () => {
    const g = await steps();
    const p = (await add(g, 'p')).steps[0].id as string;
    const sub = (await add(g, 'c', p)).steps[0].subSteps[0].id as string;
    expect((await call('post', A, `/${g}/steps`, { title: 'gc', parentStepId: sub })).status).toBe(422);
    expect((await call('post', A, `/${g}/steps`, { title: 'x', parentStepId: ZERO })).status).toBe(422);
    const t = (await call('post', A, '', { name: 't', type: 'todo' })).body.data.id;
    const ts = (await call('post', A, `/${t}/steps`, { title: 'a' })).body.data.steps[0].id;
    expect((await add(t, 'x', ts)).steps[0].subSteps).toHaveLength(1);
    expect((await call('put', A, `/${t}/steps/order`, { stepIds: [ts] })).status).toBe(422);
  });

  it('progress counts main steps only; current step = first undone', async () => {
    const g = await steps();
    const a = (await add(g, 'a')).steps[0].id as string;
    await add(g, 'b');
    const r0 = await add(g, 'c');
    expect(r0.currentStepId).toBe(a);
    const r = (await call('put', A, `/${g}/steps/${a}`, { done: true })).body.data;
    expect(r.progress).toEqual({ done: 1, total: 3, percent: 33 });
    expect(r.currentStepId).toBe(r.steps[1].id);
  });

  it('reorder needs the exact set of main step ids; sub-steps keep insertion order', async () => {
    const g = await steps();
    const a = (await add(g, 'a')).steps[0].id as string;
    const b = (await add(g, 'b')).steps[1].id as string;
    const c = (await add(g, 'c')).steps[2].id as string;
    await add(g, 'x', a); await add(g, 'y', a);
    const r = await call('put', A, `/${g}/steps/order`, { stepIds: [c, a, b] });
    expect(r.body.data.steps.map((s: { id: string }) => s.id)).toEqual([c, a, b]);
    expect(r.body.data.steps[1].subSteps.map((s: { title: string }) => s.title)).toEqual(['x', 'y']);
    expect(r.body.data.currentStepId).toBe(c);
    for (const bad of [[a, b], [a, b, b], [a, b, c, ZERO], [a, b, ZERO]]) {
      expect((await call('put', A, `/${g}/steps/order`, { stepIds: bad })).status).toBe(422);
    }
    expect((await add(g, 'd')).steps.map((s: { title: string }) => s.title)).toEqual(['c', 'a', 'b', 'd']);
  });
});

describe('sub-step reorder and caps', () => {
  const order = (auth: string, gid: string, stepIds: string[], parentStepId: string) =>
    call('put', auth, `/${gid}/steps/order`, { stepIds, parentStepId });
  const todo = async () => (await call('post', A, '', { name: 't', type: 'todo' })).body.data.id as string;
  const ids = (s: { subSteps: { id: string }[] }) => s.subSteps.map((x) => x.id);

  it('reorders sub-steps of a todo goal without touching done state', async () => {
    const g = await todo();
    const p = (await add(g, 'p')).steps[0].id as string;
    const q = (await add(g, 'q')).steps[1].id as string;
    await add(g, 'a', p); await add(g, 'b', p);
    const [a, b] = ids((await add(g, 'z', q)).steps[0]);
    await call('put', A, `/${g}/steps/${b}`, { done: true });

    const r = await order(A, g, [b, a], p);
    expect(r.status).toBe(200);
    const after = (await get(g)).steps;
    expect(after[0]).toMatchObject({ done: false, subSteps: [{ id: b, done: true }, { id: a, done: false }] });
    expect(after.map((s: { id: string }) => s.id)).toEqual([p, q]);

    const [z] = ids(after[1]);
    for (const bad of [[], [a], [a, a], [a, b, ZERO], [a, z]]) {
      const x = await order(A, g, bad, p);
      expect(x.status).toBe(422);
      expect(x.body.error.details[0].field).toBe('stepIds');
    }
    const other = (await add(await todo(), 'o')).steps[0].id as string;
    for (const parent of [other, a, ZERO]) {
      const x = await order(A, g, [b, a], parent);
      expect(x.status).toBe(422);
      expect(x.body.error.details[0].field).toBe('parentStepId');
    }
    expect((await order(A, g, [b, a], 'nope')).status).toBe(422);
    expect((await order(Bu, g, [a, b], p)).status).toBe(404);
    expect(ids((await get(g)).steps[0])).toEqual([b, a]);
  });

  it('reorders more than 500 sub-steps; other routes keep the 10kb body limit', async () => {
    const g = await todo();
    const p = (await add(g, 'p')).steps[0].id as string;
    await pool.query(
      `INSERT INTO goal_steps (id, goal_id, parent_step_id, title, position)
       SELECT gen_random_uuid(), $1, $2, 's', i FROM generate_series(1, 501) i`, [g, p]);
    const reversed = ids((await get(g)).steps[0]).reverse();
    expect((await order(A, g, reversed, p)).status).toBe(200);
    expect(ids((await get(g)).steps[0])).toEqual(reversed);
    expect((await call('post', A, `/${g}/steps`, { title: 'x'.repeat(11_000) })).status).toBe(413);
  });
});

describe('todo goal derived done', () => {
  it('follows the steps both ways and resets with the period', async () => {
    const created = (await call('post', A, '', { name: 't', type: 'todo' })).body.data;
    expect(created.done).toBe(false);
    const g = created.id as string;
    const p = (await add(g, 'p')).steps[0].id as string;
    await add(g, 'a', p);
    const [a, b] = (await add(g, 'b', p)).steps[0].subSteps.map((x: { id: string }) => x.id);
    const tick = async (sid: string, done: boolean) => (await call('put', A, `/${g}/steps/${sid}`, { done })).body.data;

    expect((await tick(a, true)).done).toBe(false);
    expect((await tick(b, true)).done).toBe(true);
    expect((await tick(a, false)).done).toBe(false);
    expect((await tick(p, true))).toMatchObject({ done: true, steps: [{ subProgress: { done: 2, total: 2 } }] });

    let r = await add(g, 'c', p);
    expect(r.done).toBe(false);
    expect((await call('delete', A, `/${g}/steps/${r.steps[0].subSteps[2].id}`)).body.data.done).toBe(true);
    r = await add(g, 'q');
    expect(r.done).toBe(false);
    expect((await call('delete', A, `/${g}/steps/${r.steps[1].id}`)).body.data.done).toBe(true);

    expect((await call('put', A, `/${g}`, { name: 't', done: true })).status).toBe(422);
    await pool.query("UPDATE goals SET period = '1999-01-01' WHERE id = $1", [g]);
    expect((await get(g)).done).toBe(false);
    expect(await get(await steps())).not.toHaveProperty('done');
  });
});

describe('recurring reset', () => {
  it('freq none is accepted and keeps marks', async () => {
    const t = (await call('post', A, '', { name: 'n', type: 'todo', freq: 'none' })).body.data;
    expect(t).toMatchObject({ freq: 'none', period: 'none' });
    const id = (await add(t.id, 'a')).steps[0].id as string;
    await call('put', A, `/${t.id}/steps/${id}`, { done: true });
    expect((await get(t.id)).steps[0].done).toBe(true);
  });
  it('stale period unchecks everything and updates period on read; freq change keeps marks', async () => {
    const g = (await call('post', A, '', { name: 't', type: 'todo', freq: 'weekly' })).body.data.id as string;
    const id = (await add(g, 'a')).steps[0].id as string;
    await call('put', A, `/${g}/steps/${id}`, { done: true });
    const cur = (await get(g)).period as string;
    expect((await get(g)).steps[0].done).toBe(true);

    await pool.query("UPDATE goals SET period = '1999-01-04' WHERE id = $1", [g]);
    const list = (await call('get', A, '')).body.data.find((x: { id: string }) => x.id === g);
    expect(list).toMatchObject({ period: cur, progress: { done: 0, total: 1 } });

    await call('put', A, `/${g}/steps/${id}`, { done: true });
    await pool.query("UPDATE goals SET period = '1999-01-04' WHERE id = $1", [g]);
    expect((await call('put', A, `/${g}/steps/${id}`, { done: true })).body.data.steps[0].done).toBe(true); // reset before write

    const m = (await call('put', A, `/${g}`, { name: 't', freq: 'monthly' })).body.data;
    expect(m).toMatchObject({ freq: 'monthly', steps: [{ done: true }] });
    expect(m.period).toMatch(/^\d{4}-\d\d$/);
  });
});
