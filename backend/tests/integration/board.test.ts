import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';

const PREFIX = `boardtest_${randomBytes(6).toString('hex')}_`;
let n = 0;
const app = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });
const B = '/api/v1/board';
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

const cols = (...names: string[]) => names.map((name) => ({ name }));
type Board = { id: string; columns: { id: string; name: string }[]; fields: { id: string; name: string; type: string }[]; cards: Card[]; progress: { done: number; total: number } };
type Card = { id: string; columnId: string; position: number; title: string; fieldValues: Record<string, string>; tags: string[] };

async function mk(auth = A, columns = cols('todo', 'doing', 'done'), fields: object[] = []): Promise<Board> {
  const r = await call('post', auth, '/projects', { name: 'p', columns, fields });
  expect(r.status).toBe(201);
  return r.body.data;
}
const addCard = async (pid: string, columnId: string, title: string, extra: object = {}) =>
  (await call('post', A, `/projects/${pid}/cards`, { columnId, title, ...extra })).body.data as Card;
const board = async (pid: string): Promise<Board> => (await call('get', A, `/projects/${pid}`)).body.data;
const colTitles = (b: Board, colId: string) => b.cards.filter((c) => c.columnId === colId).map((c) => c.title);
const dense = (b: Board) => {
  for (const col of b.columns) expect(b.cards.filter((c) => c.columnId === col.id).map((c) => c.position)).toEqual(
    b.cards.filter((c) => c.columnId === col.id).map((_, i) => i));
};

describe('auth + ownership', () => {
  it('401 without a token on every route', async () => {
    const routes: ['get' | 'post' | 'put' | 'delete', string][] = [
      ['get', '/projects'], ['post', '/projects'], ['get', `/projects/${ZERO}`], ['put', `/projects/${ZERO}`], ['delete', `/projects/${ZERO}`],
      ['post', `/projects/${ZERO}/cards`], ['put', `/projects/${ZERO}/cards/${ZERO}`], ['post', `/projects/${ZERO}/cards/${ZERO}/move`],
      ['delete', `/projects/${ZERO}/cards/${ZERO}`], ['post', '/import'],
    ];
    for (const [m, p] of routes) expect((await call(m, null, p, {})).status).toBe(401);
  });
  it('foreign and malformed ids give identical 404s', async () => {
    const b = await mk();
    const c = await addCard(b.id, b.columns[0].id, 'x');
    const body = { columnId: b.columns[0].id, title: 'y' };
    const rs = [
      await call('get', Bu, `/projects/${b.id}`), await call('put', Bu, `/projects/${b.id}`, { name: 'n', columns: cols('a') }),
      await call('delete', Bu, `/projects/${b.id}`), await call('post', Bu, `/projects/${b.id}/cards`, body),
      await call('put', Bu, `/projects/${b.id}/cards/${c.id}`, body),
      await call('post', Bu, `/projects/${b.id}/cards/${c.id}/move`, { columnId: b.columns[0].id, index: 0 }),
      await call('delete', Bu, `/projects/${b.id}/cards/${c.id}`),
      await call('get', A, '/projects/not-a-uuid'), await call('put', A, `/projects/${b.id}/cards/nope`, body),
      await call('get', A, `/projects/${ZERO}`),
    ];
    for (const r of rs) { expect(r.status).toBe(404); expect(r.body).toEqual(rs[0].body); }
    expect((await call('get', Bu, '/projects')).body.data).toEqual([]);
    expect((await board(b.id)).cards).toHaveLength(1);
  });
});

describe('projects', () => {
  it('creates in request order; rejects ids, 0 columns, unknown keys', async () => {
    const b = await mk(A, cols('ไอเดีย', 'b', 'เสร็จ'), [{ name: 'ผู้รับผิดชอบ', type: 'text' }, { name: 'งบ', type: 'number' }]);
    expect(b.columns.map((c) => c.name)).toEqual(['ไอเดีย', 'b', 'เสร็จ']);
    expect(b.fields.map((f) => f.type)).toEqual(['text', 'number']);
    expect(b.progress).toEqual({ done: 0, total: 0 });
    const bad = [{ name: 'p', columns: [{ id: randomUUID(), name: 'a' }] }, { name: 'p', columns: [] }, { name: 'p', columns: cols('a'), userId: ZERO },
      { name: '', columns: cols('a') }, { name: 'p', columns: cols('  ') }];
    for (const x of bad) expect((await call('post', A, '/projects', x)).status).toBe(422);
  });
  it('summary counts cards in the last column as done', async () => {
    const b = await mk();
    await addCard(b.id, b.columns[0].id, 'a');
    await addCard(b.id, b.columns[2].id, 'b');
    const s = (await call('get', A, '/projects')).body.data.find((x: { id: string }) => x.id === b.id);
    expect(s).toMatchObject({ cardCount: 2, doneCount: 1 });
    expect((await board(b.id)).progress).toEqual({ done: 1, total: 2 });
  });
  it('settings PUT: rename, reorder, add, delete column moves cards, response order = request order', async () => {
    const b = await mk(A, cols('a', 'b', 'c'));
    const [a, bb, c] = b.columns;
    await addCard(b.id, a.id, 'a1'); await addCard(b.id, bb.id, 'b1'); await addCard(b.id, bb.id, 'b2'); await addCard(b.id, c.id, 'c1');
    // new order: [c(renamed), NEW, a]; b deleted; first column = c
    const r = await call('put', A, `/projects/${b.id}`, { name: 'renamed', columns: [{ id: c.id, name: 'C!', color: '#AABBCC' }, { name: 'new' }, { id: a.id, name: 'a' }] });
    expect(r.status).toBe(200);
    const nb: Board = r.body.data;
    expect(nb.name).toBe('renamed');
    expect(nb.columns.map((x) => x.name)).toEqual(['C!', 'new', 'a']);
    expect(nb.columns[0]).toMatchObject({ id: c.id, color: '#aabbcc' });
    expect(nb.columns[2].id).toBe(a.id);
    expect(colTitles(nb, c.id)).toEqual(['c1', 'b1', 'b2']); // orphans appended in old order
    expect(colTitles(nb, a.id)).toEqual(['a1']);
    dense(nb);
  });
  it('settings PUT: deleting a field strips values, type change prunes invalid ones', async () => {
    const b = await mk(A, cols('a'), [{ name: 'f1', type: 'text' }, { name: 'f2', type: 'text' }]);
    const [f1, f2] = b.fields;
    await addCard(b.id, b.columns[0].id, 'c1', { fieldValues: { [f1.id]: '42', [f2.id]: 'keep' } });
    await addCard(b.id, b.columns[0].id, 'c2', { fieldValues: { [f1.id]: 'abc' } });
    const r = await call('put', A, `/projects/${b.id}`, { name: 'p', columns: [{ id: b.columns[0].id, name: 'a' }], fields: [{ id: f1.id, name: 'f1', type: 'number' }] });
    const cards = (r.body.data as Board).cards;
    expect(cards[0].fieldValues).toEqual({ [f1.id]: '42' });
    expect(cards[1].fieldValues).toEqual({});
  });
  it('settings PUT: foreign/duplicate ids give 422 with a path', async () => {
    const b = await mk(); const other = await mk(Bu);
    const keep = b.columns.map((c) => ({ id: c.id, name: c.name }));
    const r1 = await call('put', A, `/projects/${b.id}`, { name: 'p', columns: [...keep.slice(0, 2), { id: other.columns[0].id, name: 'x' }] });
    expect(r1.status).toBe(422); expect(r1.body.error.details[0].field).toBe('columns.2.id');
    expect((await call('put', A, `/projects/${b.id}`, { name: 'p', columns: [keep[0], keep[0]] })).status).toBe(422);
    expect((await call('put', A, `/projects/${b.id}`, { name: 'p', columns: keep, fields: [{ id: randomUUID(), name: 'f', type: 'text' }] })).status).toBe(422);
    expect((await board(b.id)).columns).toHaveLength(3); // nothing changed
  });
  it('delete cascades to all four tables', async () => {
    const b = await mk(A, cols('a', 'b'), [{ name: 'f', type: 'text' }]);
    await addCard(b.id, b.columns[0].id, 'x');
    expect((await call('delete', A, `/projects/${b.id}`)).status).toBe(204);
    for (const t of ['board_projects', 'board_columns', 'board_fields', 'board_cards']) {
      const col = t === 'board_projects' ? 'id' : 'project_id';
      expect((await pool.query(`SELECT 1 FROM ${t} WHERE ${col} = $1`, [b.id])).rowCount).toBe(0);
    }
  });
  it('LIMIT_REACHED at 50 projects', async () => {
    const u = await newUser();
    const uid = (await pool.query('SELECT id FROM users WHERE email = $1', [`${PREFIX}${n}@example.test`])).rows[0].id;
    await pool.query(`INSERT INTO board_projects (id, user_id, name, position) SELECT gen_random_uuid(), $1, 'p', g FROM generate_series(0, 49) g`, [uid]);
    const r = await call('post', u, '/projects', { name: 'p', columns: cols('a') });
    expect(r.status).toBe(422); expect(r.body.error.code).toBe('LIMIT_REACHED');
  });
});

describe('cards', () => {
  it('create appends, validates column, tags normalised, unknown key 422', async () => {
    const b = await mk(); const other = await mk(Bu);
    const [c0, c1] = b.columns;
    await addCard(b.id, c0.id, 'one');
    const two = await addCard(b.id, c0.id, 'two', { tags: ['#a', 'a', '#a', 'b'] });
    expect(two).toMatchObject({ position: 1, tags: ['a', 'b'] });
    const x = await call('post', A, `/projects/${b.id}/cards`, { columnId: other.columns[0].id, title: 'z' });
    expect(x.status).toBe(422); expect(x.body.error.details[0].field).toBe('columnId');
    expect((await call('post', A, `/projects/${b.id}/cards`, { columnId: c1.id, title: 'z', extra: 1 })).status).toBe(422);
    expect((await call('post', A, `/projects/${b.id}/cards`, { columnId: c1.id, title: 'z', tags: Array.from({ length: 9 }, (_, i) => `t${i}`) })).status).toBe(422);
  });
  it('LIMIT_REACHED at 2000 cards', async () => {
    const b = await mk();
    await pool.query(
      `INSERT INTO board_cards (id, project_id, column_id, title, position) SELECT gen_random_uuid(), $1, $2, 't', g FROM generate_series(0, 1999) g`,
      [b.id, b.columns[0].id]);
    const r = await call('post', A, `/projects/${b.id}/cards`, { columnId: b.columns[0].id, title: 'over' });
    expect(r.status).toBe(422); expect(r.body.error.code).toBe('LIMIT_REACHED');
  });
  it('update: same column keeps position, other column goes to the end and old column renumbers', async () => {
    const b = await mk(); const [c0, c1] = b.columns;
    const a = await addCard(b.id, c0.id, 'a'); await addCard(b.id, c0.id, 'b'); await addCard(b.id, c0.id, 'c');
    await addCard(b.id, c1.id, 'x');
    const same = await call('put', A, `/projects/${b.id}/cards/${a.id}`, { columnId: c0.id, title: 'a2', dueDate: '2026-12-01', priority: 'high' });
    expect(same.body.data).toMatchObject({ title: 'a2', position: 0, dueDate: '2026-12-01', priority: 'high' });
    const mv = await call('put', A, `/projects/${b.id}/cards/${a.id}`, { columnId: c1.id, title: 'a2' });
    expect(mv.body.data).toMatchObject({ columnId: c1.id, position: 1 });
    const nb = await board(b.id);
    expect(colTitles(nb, c0.id)).toEqual(['b', 'c']); expect(colTitles(nb, c1.id)).toEqual(['x', 'a2']); dense(nb);
    expect((await call('put', A, `/projects/${b.id}/cards/${a.id}`, { columnId: c1.id, title: 'a', bogus: 1 })).status).toBe(422);
  });
  it('field values are validated per type; empty string removes', async () => {
    const b = await mk(A, cols('a'), [{ name: 'l', type: 'link' }, { name: 'n', type: 'number' }, { name: 'd', type: 'date' }, { name: 't', type: 'text' }]);
    const [l, nn, d, t] = b.fields; const col = b.columns[0].id;
    const post = (fieldValues: object) => call('post', A, `/projects/${b.id}/cards`, { columnId: col, title: 'c', fieldValues });
    expect((await post({ [l.id]: 'javascript:alert(1)' })).status).toBe(422);
    expect((await post({ [nn.id]: 'abc' })).status).toBe(422);
    expect((await post({ [d.id]: '2026-02-30' })).status).toBe(422);
    expect((await post({ [randomUUID()]: 'x' })).status).toBe(422);
    const ok = await post({ [l.id]: 'https://e.test/x', [nn.id]: '-1.5e3', [d.id]: '2026-02-28', [t.id]: '' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.fieldValues).toEqual({ [l.id]: 'https://e.test/x', [nn.id]: '-1.5e3', [d.id]: '2026-02-28' });
  });
  it('move: within and across columns, boundaries, out of range, no-op; positions dense', async () => {
    const b = await mk(); const [c0, c1] = b.columns;
    const [a, bb, c] = [await addCard(b.id, c0.id, 'a'), await addCard(b.id, c0.id, 'b'), await addCard(b.id, c0.id, 'c')];
    await addCard(b.id, c1.id, 'x');
    const mv = (id: string, columnId: string, index: number) => call('post', A, `/projects/${b.id}/cards/${id}/move`, { columnId, index });
    expect((await mv(a.id, c0.id, 2)).body.data.position).toBe(2);         // down to the end
    expect(colTitles(await board(b.id), c0.id)).toEqual(['b', 'c', 'a']);
    await mv(a.id, c0.id, 0);                                              // up to the top
    expect(colTitles(await board(b.id), c0.id)).toEqual(['a', 'b', 'c']);
    expect((await mv(a.id, c0.id, 3)).status).toBe(422);                   // n = 2 excluding moved
    expect((await mv(a.id, c0.id, 0)).status).toBe(200);                   // no-op
    expect((await mv(bb.id, c1.id, 0)).body.data).toMatchObject({ columnId: c1.id, position: 0 });
    expect((await mv(c.id, c1.id, 2)).body.data.position).toBe(2);         // index n in target
    expect((await mv(c.id, c1.id, 5)).status).toBe(422);
    expect((await mv(c.id, randomUUID(), 0)).status).toBe(422);
    const nb = await board(b.id);
    expect(colTitles(nb, c0.id)).toEqual(['a']); expect(colTitles(nb, c1.id)).toEqual(['b', 'x', 'c']); dense(nb);
    expect((await call('post', A, `/projects/${b.id}/cards/${a.id}/move`, { columnId: c0.id, index: 0, extra: 1 })).status).toBe(422);
  });
  it('delete renumbers siblings', async () => {
    const b = await mk(); const c0 = b.columns[0].id;
    await addCard(b.id, c0, 'a'); const bb = await addCard(b.id, c0, 'b'); await addCard(b.id, c0, 'c');
    expect((await call('delete', A, `/projects/${b.id}/cards/${bb.id}`)).status).toBe(204);
    const nb = await board(b.id);
    expect(colTitles(nb, c0)).toEqual(['a', 'c']); dense(nb);
    expect((await call('delete', A, `/projects/${b.id}/cards/${bb.id}`)).status).toBe(404);
  });
  it('parallel moves leave positions dense and unique', async () => {
    const b = await mk(); const [c0, c1] = b.columns;
    const cards: Card[] = [];
    for (let i = 0; i < 8; i++) cards.push(await addCard(b.id, i % 2 ? c1.id : c0.id, `c${i}`));
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) =>
      call('post', A, `/projects/${b.id}/cards/${cards[i % 8].id}/move`, { columnId: i % 3 ? c0.id : c1.id, index: 0 })));
    for (const r of rs) expect(r.status).toBe(200);
    const nb = await board(b.id);
    expect(nb.cards).toHaveLength(8); dense(nb);
  });
});

describe('body limits', () => {
  it('accepts 10kb-128kb (5000-char column name), rejects > 128kb with 413', async () => {
    const big = await call('post', A, '/projects', { name: 'p', columns: [{ name: 'x'.repeat(5000) }, { name: 'y'.repeat(20_000) }] });
    expect(big.status).toBe(201);
    expect(big.body.data.columns[0].name).toHaveLength(5000);
    const huge = await call('post', A, '/projects', { name: 'p', columns: [{ name: 'x'.repeat(140_000) }] });
    expect(huge.status).toBe(413);
  });
});

describe('import', () => {
  const proj = (over: object = {}) => ({
    name: 'old',
    columns: [{ clientId: 'c1', name: 'todo', color: null }, { clientId: 'c2', name: 'done', color: '#22c55e' }],
    fields: [{ clientId: 'f1', name: 'budget', type: 'number' }],
    cards: [
      { columnClientId: 'c2', title: 'z', fieldValues: { f1: '5' } },
      { columnClientId: 'c1', title: 'a' }, { columnClientId: 'c1', title: 'b', tags: ['#t'] },
    ],
    ...over,
  });
  it('maps ids, preserves order, in request order', async () => {
    const u = await newUser();
    const r = await call('post', u, '/import', { projects: [proj(), proj({ name: 'second' })] });
    expect(r.status).toBe(201);
    const [p1, p2]: Board[] = r.body.data.projects;
    expect(p2.name).toBe('second');
    expect(p1.columns.map((c) => c.name)).toEqual(['todo', 'done']);
    expect(p1.cards.map((c) => c.title)).toEqual(['a', 'b', 'z']);
    expect(p1.cards[2].fieldValues).toEqual({ [p1.fields[0].id]: '5' });
    expect(p1.cards[1].tags).toEqual(['t']);
    dense(p1);
  });
  it('is atomic and rejects unknown client ids', async () => {
    const u = await newUser();
    const before = (await pool.query('SELECT count(*)::int c FROM board_projects')).rows[0].c;
    const bads = [
      { projects: [proj(), proj({ cards: [{ columnClientId: 'nope', title: 'x' }] })] },
      { projects: [proj({ cards: [{ columnClientId: 'c1', title: 'x', fieldValues: { zz: '1' } }] })] },
      { projects: [proj(), proj({ cards: [{ columnClientId: 'c1', title: 'x', fieldValues: { f1: 'notnum' } }] })] },
    ];
    for (const b of bads) expect((await call('post', u, '/import', b)).status).toBe(422);
    expect((await pool.query('SELECT count(*)::int c FROM board_projects')).rows[0].c).toBe(before);
    expect((await call('get', u, '/projects')).body.data).toEqual([]);
  });
});
