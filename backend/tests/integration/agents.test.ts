import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import { renderSkillMd } from '../../src/services/agents.render.js';

const PREFIX = `agtest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const verifier = { googleVerifier: { async verify() { throw new Error('unused'); } } };
const app = createApp({ ...verifier, rateLimit: false });
const api = () => request(app);
const B = '/api/v1/agents';
const ZERO = '00000000-0000-4000-8000-000000000000';

async function newUser() {
  const r = await api().post('/api/v1/auth/register').send({ email: `${PREFIX}${++n}@example.test`, password: 'password-123' });
  return `Bearer ${r.body.data.accessToken as string}`;
}
const call = (m: 'get' | 'post' | 'put' | 'delete', auth: string | null, path: string, body?: object, a = app) => {
  let t = request(a)[m](`${B}${path}`);
  if (auth) t = t.set('Authorization', auth);
  return body ? t.send(body) : t;
};
const sec = (type: string, body = 'text') => ({ type, body });
const valid = (over: object = {}) => ({ name: 'reviewer', description: 'Reviews code', sections: [sec('Purpose', 'p'), sec('Rules', '- r')], ...over });
const ALL = ['Role', 'Purpose', 'Description', 'Rules', 'Verification', 'Steps', 'Examples', 'Notes'];

let A: string;
let Bu: string;
beforeAll(async () => { A = await newUser(); Bu = await newUser(); });
afterAll(async () => {
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

describe('auth', () => {
  it('every route needs a valid token', async () => {
    expect((await call('post', null, '', valid())).status).toBe(401);
    expect((await call('get', null, '')).status).toBe(401);
    expect((await call('get', null, `/${ZERO}`)).status).toBe(401);
    expect((await call('put', null, `/${ZERO}`, valid())).status).toBe(401);
    expect((await call('get', null, `/${ZERO}/skill`)).status).toBe(401);
    expect((await call('delete', null, `/${ZERO}`)).status).toBe(401);
    expect((await call('get', 'Bearer forged.token.value', '')).status).toBe(401);
  });
});

describe('create', () => {
  it('201 AgentWithSkill; empty sections ok; Thai multi-line description round-trips', async () => {
    const u = await newUser();
    const r = await call('post', u, '', valid());
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ name: 'reviewer', sections: [sec('Purpose', 'p'), sec('Rules', '- r')] });
    expect(r.body.data.id).toBeTruthy();
    expect(r.body.data.createdAt).toBeTruthy();
    expect(r.body.data.skillMd).toBe(renderSkillMd(r.body.data));
    expect((await call('post', u, '', valid({ name: 'empty', sections: [] }))).status).toBe(201);
    const th = await call('post', u, '', valid({ name: 'thai', description: 'สรุปรายจ่าย\r\nใช้เมื่อขอรายงาน\tok' }));
    expect(th.status).toBe(201);
    expect(th.body.data.description).toBe('สรุปรายจ่าย\r\nใช้เมื่อขอรายงาน\tok');
  });

  it('422 for invalid input', async () => {
    const bad: object[] = [
      { name: 'Upper' }, { name: 'a_b' }, { name: 'a b' }, { name: '' }, { name: 'a'.repeat(65) },
      { description: '' }, { description: '   ' }, { description: 'x'.repeat(1025) }, { description: 'a\u0000b' }, { description: 'a\u0001b' },
      { description: 'a\u2028b' }, { description: 'a\u2029b' }, { description: 'a\u0085b' }, { description: 'a\ud800b' },
      { sections: undefined }, { sections: 'x' }, { sections: ALL.concat('Notes').map((t) => sec(t)) },
      { sections: [sec('role')] }, { sections: [sec('Tools')] }, { sections: [sec('Rules'), sec('Rules')] },
      { sections: [sec('Rules', '')] }, { sections: [sec('Rules', ' \n ')] }, { sections: [sec('Rules', 'x'.repeat(5001))] },
      { sections: ALL.slice(0, 5).map((t) => sec(t, 'x'.repeat(4001))) },
      { sections: [sec('Rules', 'a\u0000b')] }, { sections: [sec('Rules', 'a\ud800b')] },
      { sections: [{ type: 'Rules', body: 'x', extra: 1 }] },
      { userId: 'x' }, { instructions: 'x' }, { tools: [] }, { name: 5 }, { sections: [{ type: 5, body: 'x' }] },
    ];
    for (const b of bad) {
      const r = await call('post', A, '', valid(b));
      expect(r.status, JSON.stringify(b).slice(0, 80)).toBe(422);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
    }
    const dup = await call('post', A, '', valid({ sections: [sec('Rules'), sec('Rules')] }));
    expect(dup.body.error.details[0].field).toBe('sections.1.type');
  });

  it('boundaries OK, incl. body > 10kb; hyphen names valid', async () => {
    const u = await newUser();
    const r = await call('post', u, '', valid({ name: 'a'.repeat(64), description: 'd'.repeat(1024), sections: ALL.map((t) => sec(t, 'ก'.repeat(2500))) }));
    expect(r.status).toBe(201);
    expect(r.body.data.sections).toHaveLength(8);
    expect((await call('post', u, '', valid({ name: 'a--b', sections: [sec('Notes', 'x'.repeat(5000))] }))).status).toBe(201);
    expect((await call('post', u, '', valid({ name: '-' }))).status).toBe(201);
  });

  it('409 on duplicate name; other user ok; concurrent duplicate -> one 201 one 409', async () => {
    const u = await newUser();
    expect((await call('post', u, '', valid())).status).toBe(201);
    const dup = await call('post', u, '', valid());
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('AGENT_NAME_TAKEN');
    expect((await call('post', Bu, '', valid({ name: 'shared-name' }))).status).toBe(201);
    expect((await call('post', u, '', valid({ name: 'shared-name' }))).status).toBe(201);
    const rs = await Promise.all([1, 2].map(() => call('post', u, '', valid({ name: 'race' }))));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('101st agent -> 422 LIMIT_REACHED; PUT still works at 100', async () => {
    const u = await newUser();
    const uid = (await pool.query('SELECT id FROM users WHERE email = $1', [`${PREFIX}${n}@example.test`])).rows[0].id;
    await pool.query(
      `INSERT INTO agents (id, user_id, name, description, sections)
       SELECT gen_random_uuid(), $1, 'bulk-' || g, 'd', '[]'::jsonb FROM generate_series(1, 100) g`, [uid]);
    const r = await call('post', u, '', valid());
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('LIMIT_REACHED');
    const id = (await call('get', u, '')).body.data[0].id as string;
    expect((await call('put', u, `/${id}`, valid({ name: 'renamed' }))).status).toBe(200);
  });
});

describe('read, download, delete', () => {
  it('list: own only, newest first, sectionTypes ordered, no sections/skillMd; empty -> []', async () => {
    const u = await newUser();
    expect((await call('get', u, '')).body).toEqual({ data: [] });
    await call('post', u, '', valid({ name: 'first', sections: [sec('Rules'), sec('Purpose')] }));
    await call('post', u, '', valid({ name: 'second', sections: [] }));
    const r = await call('get', u, '');
    expect(r.body.data.map((a: { name: string }) => a.name)).toEqual(['second', 'first']);
    expect(r.body.data[0].sectionTypes).toEqual([]);
    expect(r.body.data[1].sectionTypes).toEqual(['Rules', 'Purpose']);
    expect(r.body.data[0]).not.toHaveProperty('sections');
    expect(r.body.data[0]).not.toHaveProperty('skillMd');
  });

  it('search ?q=: case-insensitive contains on name, own only, wildcards literal, blank = all, too long -> 422', async () => {
    const u = await newUser();
    for (const name of ['weekly-report', 'weekly-digest', 'code-review', 'ab', 'axb']) {
      await call('post', u, '', valid({ name }));
    }
    await call('post', Bu, '', valid({ name: 'weekly-other-user' }));
    const names = async (q: string) =>
      ((await call('get', u, `?q=${encodeURIComponent(q)}`)).body.data as { name: string }[]).map((a) => a.name).sort();
    expect(await names('WEEKLY')).toEqual(['weekly-digest', 'weekly-report']);
    expect(await names('review')).toEqual(['code-review']);
    expect(await names('a_')).toEqual([]); // "_" is literal, not a one-char wildcard
    expect(await names('%')).toEqual([]);
    expect(await names('nomatch')).toEqual([]);
    expect(await names('  ')).toHaveLength(5);
    expect((await call('get', u, `?q=${'x'.repeat(65)}`)).status).toBe(422);
  });

  it('get returns skillMd; foreign / random / malformed ids give identical 404', async () => {
    const created = (await call('post', A, '', valid({ name: 'get-me' }))).body.data;
    const r = await call('get', A, `/${created.id}`);
    expect(r.status).toBe(200);
    expect(r.body.data.skillMd).toBe(renderSkillMd(created));
    const f = await call('get', Bu, `/${created.id}`);
    const z = await call('get', Bu, `/${ZERO}`);
    const m = await call('get', Bu, '/not-a-uuid');
    expect([f.status, z.status, m.status]).toEqual([404, 404, 404]);
    expect(f.body).toEqual(z.body);
    expect(f.body).toEqual(m.body);
  });

  it('skill download has headers and raw body; foreign -> 404 JSON', async () => {
    const created = (await call('post', A, '', valid({ name: 'dl' }))).body.data;
    const r = await call('get', A, `/${created.id}/skill`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/markdown; charset=utf-8/);
    expect(r.headers['content-disposition']).toBe('attachment; filename="SKILL.md"');
    expect(r.text).toBe(renderSkillMd(created));
    const f = await call('get', Bu, `/${created.id}/skill`);
    expect(f.status).toBe(404);
    expect(f.body.error.code).toBe('NOT_FOUND');
  });

  it('delete: own 204 then 404; foreign 404 and row kept; twice 404', async () => {
    const id = (await call('post', A, '', valid({ name: 'del' }))).body.data.id as string;
    expect((await call('delete', Bu, `/${id}`)).status).toBe(404);
    expect((await call('get', A, `/${id}`)).status).toBe(200);
    expect((await call('delete', A, `/${id}`)).status).toBe(204);
    expect((await call('get', A, `/${id}`)).status).toBe(404);
    expect((await call('delete', A, `/${id}`)).status).toBe(404);
  });
});

describe('PUT', () => {
  it('full replace keeps id/createdAt, bumps updatedAt, updates skillMd', async () => {
    const u = await newUser();
    const c = (await call('post', u, '', valid({ name: 'put-me' }))).body.data;
    await new Promise((r) => setTimeout(r, 15));
    const body = { name: 'put-renamed', description: 'new', sections: [sec('Steps', 's'), sec('Role', 'r')] };
    const r = await call('put', u, `/${c.id}`, body);
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ id: c.id, createdAt: c.createdAt, ...body });
    expect(new Date(r.body.data.updatedAt).getTime()).toBeGreaterThan(new Date(c.updatedAt).getTime());
    expect(r.body.data.skillMd).toBe(renderSkillMd(body));
    expect((await call('get', u, `/${c.id}`)).body.data.sections).toEqual(body.sections);
    expect((await call('put', u, `/${c.id}`, body)).status).toBe(200); // same name as itself
  });

  it('409 on another own name; 422 leaves row unchanged; omitted sections 422; 404s', async () => {
    const u = await newUser();
    const a = (await call('post', u, '', valid({ name: 'one' }))).body.data;
    await call('post', u, '', valid({ name: 'two' }));
    expect((await call('put', u, `/${a.id}`, valid({ name: 'two' }))).body.error.code).toBe('AGENT_NAME_TAKEN');
    expect((await call('put', u, `/${a.id}`, valid({ name: 'Bad' }))).status).toBe(422);
    expect((await call('put', u, `/${a.id}`, valid({ sections: undefined }))).status).toBe(422);
    const after = (await call('get', u, `/${a.id}`)).body.data;
    expect(after.name).toBe('one');
    expect(after.sections).toEqual(a.sections);
    expect((await call('put', Bu, `/${a.id}`, valid({ name: 'hijack' }))).status).toBe(404);
    expect((await call('put', u, `/${ZERO}`, valid())).status).toBe(404);
    expect((await call('put', u, '/not-a-uuid', valid())).status).toBe(404);
    expect((await call('get', u, `/${a.id}`)).body.data.name).toBe('one');
  });
});

describe('body limits', () => {
  it('> 128kb -> 413 on agents; 10kb limit still applies elsewhere', async () => {
    const big = await call('post', A, '', { ...valid(), pad: 'x'.repeat(129 * 1024) });
    expect(big.status).toBe(413);
    const other = await api().post('/api/v1/auth/login').send({ email: 'a@example.test', password: 'x'.repeat(20 * 1024) });
    expect(other.status).toBe(413);
  });
});

describe('database', () => {
  it('deleting a user cascades its agents', async () => {
    const u = await newUser();
    const uid = (await pool.query('SELECT id FROM users WHERE email = $1', [`${PREFIX}${n}@example.test`])).rows[0].id;
    await call('post', u, '', valid());
    expect((await pool.query('SELECT 1 FROM agents WHERE user_id = $1', [uid])).rowCount).toBe(1);
    await pool.query('DELETE FROM users WHERE id = $1', [uid]);
    expect((await pool.query('SELECT 1 FROM agents WHERE user_id = $1', [uid])).rowCount).toBe(0);
  });

  it('CHECK constraints reject bad rows that bypass zod', async () => {
    const uid = (await pool.query('SELECT id FROM users WHERE left(email, $2) = $1 LIMIT 1', [PREFIX, PREFIX.length])).rows[0].id;
    const ins = (name: string, sections: string) => pool.query(
      `INSERT INTO agents (id, user_id, name, description, sections) VALUES (gen_random_uuid(), $1, $2, 'd', $3::jsonb)`, [uid, name, sections]);
    await expect(ins('ok-name', '{}')).rejects.toMatchObject({ code: '23514' });
    await expect(ins('ok-name', '"x"')).rejects.toMatchObject({ code: '23514' });
    await expect(ins('ok-name', JSON.stringify(Array(9).fill({ type: 'Notes', body: 'x' })))).rejects.toMatchObject({ code: '23514' });
    await expect(ins('Abc', '[]')).rejects.toMatchObject({ code: '23514' });
    await expect(ins('', '[]')).rejects.toMatchObject({ code: '23514' });
  });
});

describe('rate limit', () => {
  it('121st write in a minute -> 429 (limited app)', async () => {
    const limited = createApp({ ...verifier, rateLimit: true });
    const u = await newUser(); // registered via the unlimited app
    for (let i = 0; i < 120; i++) await call('delete', u, `/${ZERO}`, undefined, limited);
    const r = await call('delete', u, `/${ZERO}`, undefined, limited);
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
  });
});
