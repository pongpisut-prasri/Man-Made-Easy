import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler, notFound } from '../../src/middleware/errorHandler.js';
import { createLyftaRouter } from '../../src/routes/lyfta.routes.js';
import { signAccessToken } from '../../src/services/token.service.js';

// Lyfta is fully mocked via injected fetch; no DB, no network.
const lyfta = (workouts: unknown[] = []) => vi.fn(async () => new Response(JSON.stringify({ total_pages: 1, workouts }), { status: 200 }));
const memKeys = () => {
  const m = new Map<string, string>();
  return {
    get: async (u: string) => m.get(u) ?? null,
    set: async (u: string, k: string) => { m.set(u, k); },
    remove: async (u: string) => { m.delete(u); },
  };
};
const noLibrary = { get: async () => ({ programs: [], images: {} }), saveExercises: async () => {}, savePrograms: async () => {} };
const noHistory = { save: async () => {}, find: async () => [] };
const mk = (f = lyfta(), limitPerMin?: number) => {
  const app = express();
  app.set('trust proxy', false);
  app.use(express.json({ limit: '10kb' }));
  app.use('/api/v1/lyfta', createLyftaRouter({ fetch: f as any, limitPerMin, keys: memKeys(), history: noHistory, library: noLibrary }));
  app.use(notFound, errorHandler);
  return { app, f };
};
const tok = (id = 'u1') => `Bearer ${signAccessToken(id).token}`;
const ok = { apiKey: 'k', from: '2026-01-01', to: '2026-01-31' };
const post = (app: any, path: string, body: unknown, auth: string | null = tok()) => {
  const r = request(app).post(`/api/v1/lyfta/${path}`);
  return (auth ? r.set('Authorization', auth) : r).send(body as any);
};

describe('lyfta routes', () => {
  it.each(['workouts', 'days', 'progress'])('%s requires authentication and never calls Lyfta', async (p) => {
    const { app, f } = mk();
    expect((await post(app, p, { ...ok, exerciseId: 1 }, null)).status).toBe(401);
    expect((await post(app, p, { ...ok, exerciseId: 1 }, 'Bearer junk')).status).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    ['workouts', { apiKey: '', from: '2026-01-01' }],
    ['workouts', { apiKey: 'x'.repeat(513), from: '2026-01-01' }],
    ['workouts', { apiKey: 'k', from: '01/01/2026' }],
    ['days', { apiKey: 'k', from: '2026-02-01', to: '2026-01-01' }],
    ['days', { apiKey: 'k', from: '2026-01-01', to: '2026-06-01' }],
    ['progress', { ...ok }],
    ['progress', { apiKey: 'k', from: '2026-01-01', exerciseId: 1 }],
    ['progress', { ...ok, exerciseId: 'abc' }],
    ['progress', { ...ok, exerciseId: 0 }],
    ['progress', { ...ok, exerciseId: 1.5 }],
    ['progress', { ...ok, name: 'x'.repeat(101) }],
  ])('%s rejects invalid body %j with 422', async (p, body) => {
    const { app, f } = mk();
    const r = await post(app, p, body);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect(f).not.toHaveBeenCalled();
  });

  it('workouts / days / progress happy paths', async () => {
    const wk = { id: 1, title: 'Push', workout_perform_date: '2026-01-05T05:00:00Z', exercises: [
      { exercise_id: 2, excercise_name: 'Bench', exercise_type: 'weight_reps', sets: [{ weight: '80', reps: '5', is_completed: true }] }] };
    const { app } = mk(lyfta([wk]));
    const a = await post(app, 'workouts', ok);
    expect(a.status).toBe(200);
    expect(a.body.data.workouts[0]).toMatchObject({ id: 1, date: '2026-01-05' });
    const b = await post(app, 'days', { apiKey: 'k', from: '2026-01-05' }); // to defaults to from
    expect(b.body.data.days).toHaveLength(1);
  });

  it('days and progress return computed data', async () => {
    const wk = { id: 1, title: 'Push', workout_perform_date: '2026-01-05T05:00:00Z', exercises: [
      { exercise_id: 2, excercise_name: 'Bench', exercise_type: 'weight_reps', sets: [{ weight: '80', reps: '5', is_completed: true }] }] };
    const { app } = mk(lyfta([wk]));
    const d = await post(app, 'days', ok);
    expect(d.body.data.days[0]).toMatchObject({ date: '2026-01-05', totals: { exercises: 1, completedSets: 1, volume: 400 } });
    const p = await post(app, 'progress', { ...ok, exerciseId: 2 });
    expect(p.body.data.points).toHaveLength(1);
    expect(p.body.meta).toBeUndefined();
    const e = await post(app, 'progress', { ...ok, name: 'nope' });
    expect(e.status).toBe(200);
    expect(e.body.data.points).toEqual([]);
    expect(e.body.meta.message).toBeTruthy();
  });

  it('maps Lyfta errors and never leaks the key or internals', async () => {
    const bad = (status: number) => mk(vi.fn(async () => new Response('secret-upstream-body', { status })));
    for (const [up, st, code] of [[401, 400, 'LYFTA_INVALID_KEY'], [429, 503, 'LYFTA_RATE_LIMITED'], [500, 502, 'LYFTA_ERROR']] as const) {
      const r = await post(bad(up).app, 'workouts', { ...ok, apiKey: 'MY-SECRET-KEY' });
      expect(r.status).toBe(st);
      expect(r.body.error.code).toBe(code);
      expect(r.text).not.toContain('MY-SECRET-KEY');
      expect(r.text).not.toContain('secret-upstream-body');
    }
    const t = mk(vi.fn(async () => { throw new Error('boom MY-SECRET-KEY'); }));
    const r = await post(t.app, 'workouts', { ...ok, apiKey: 'MY-SECRET-KEY' });
    expect(r.status).toBe(502);
    expect(r.text).not.toContain('MY-SECRET-KEY');
  });

  it('does not log the api key', async () => {
    const spies = (['log', 'error', 'warn'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { app } = mk(vi.fn(async () => { throw new Error('x'); }));
    await post(app, 'workouts', { ...ok, apiKey: 'MY-SECRET-KEY' });
    spies.forEach((s) => { expect(JSON.stringify(s.mock.calls)).not.toContain('MY-SECRET-KEY'); s.mockRestore(); });
  });

  it('rate limits per user (429), other users unaffected', async () => {
    const { app } = mk(lyfta(), 3);
    for (let i = 0; i < 3; i++) expect((await post(app, 'workouts', ok, tok('u1'))).status).toBe(200);
    const r = await post(app, 'workouts', ok, tok('u1'));
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
    expect((await post(app, 'days', ok, tok('u2'))).status).toBe(200);
    expect((await request(app).get('/api/v1/lyfta/history').set('Authorization', tok('u1'))).status).toBe(200); // not limited
  });
});

describe('lyfta saved key', () => {
  it('saves per user, uses it when apiKey is omitted, never returns it', async () => {
    const { app, f } = mk();
    const auth = tok('u1');
    const range = { from: ok.from, to: ok.to };
    expect((await post(app, 'workouts', range)).body.error.code).toBe('LYFTA_NO_KEY');
    const put = await request(app).put('/api/v1/lyfta/key').set('Authorization', auth).send({ apiKey: 'secret-k' });
    const got = await request(app).get('/api/v1/lyfta/key').set('Authorization', auth);
    expect(got.body).toEqual({ data: { saved: true } });
    expect(JSON.stringify([put.body, got.body])).not.toContain('secret-k');
    expect((await post(app, 'workouts', range)).status).toBe(200);
    expect((f.mock.calls[0] as any)[1].headers.Authorization).toBe('Bearer secret-k');
    expect((await post(app, 'workouts', range, tok('u2'))).body.error.code).toBe('LYFTA_NO_KEY'); // other users cannot use it
    expect((await request(app).delete('/api/v1/lyfta/key').set('Authorization', auth)).status).toBe(204);
    expect((await post(app, 'workouts', range)).body.error.code).toBe('LYFTA_NO_KEY');
  });
});
