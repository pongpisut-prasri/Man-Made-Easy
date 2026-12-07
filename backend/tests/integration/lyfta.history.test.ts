import { randomBytes } from 'node:crypto';
import request from 'supertest';
import express from 'express';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/db/pool.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { createLyftaRouter } from '../../src/routes/lyfta.routes.js';

// Real DB, fake Lyfta.
const PREFIX = `lhtest_${randomBytes(6).toString('hex')}_`;
const auth = createApp({ googleVerifier: { async verify() { throw new Error('unused'); } }, rateLimit: false });
let reply: unknown[] = [];
const app = express();
app.use(express.json());
app.use('/api/v1/lyfta', createLyftaRouter({ fetch: (async () => new Response(JSON.stringify({ total_pages: 1, workouts: reply }))) as typeof fetch }));
app.use(errorHandler);

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE left(email, $2) = $1', [PREFIX, PREFIX.length]);
  await pool.end();
});

const user = async (n: number) =>
  `Bearer ${(await request(auth).post('/api/v1/auth/register').send({ email: `${PREFIX}${n}@example.test`, password: 'password-123' })).body.data.accessToken}`;
const workout = (id: number, at: string, weight: string) => ({
  id, workout_perform_date: at,
  exercises: [{ exercise_id: 2, excercise_name: 'Bench', sets: [{ weight, reps: '5', is_completed: true }] }],
});

describe('lyfta history', () => {
  it('/workouts saves per day and exercise; re-fetch updates, never duplicates or erases; own data only', async () => {
    const a = await user(1);
    const b = await user(2);
    const sync = () => request(app).post('/api/v1/lyfta/workouts').set('Authorization', a).send({ apiKey: 'k', from: '2026-01-01', to: '2026-01-31' });
    const history = async (who: string, qs = '') => (await request(app).get(`/api/v1/lyfta/history${qs}`).set('Authorization', who)).body.data.exercises;

    reply = [workout(1, '2026-01-05T05:00:00Z', '80'), workout(2, '2026-01-05T09:00:00Z', '90'), workout(3, '2026-01-07T05:00:00Z', '85')];
    expect((await sync()).status).toBe(200);
    let [bench] = await history(a);
    expect(bench).toMatchObject({ exerciseId: 2, name: 'Bench', days: [{ date: '2026-01-05', topWeight: 90, sets: 2 }, { date: '2026-01-07', topWeight: 85 }] });

    reply = [workout(3, '2026-01-07T05:00:00Z', '100')];
    await sync();
    reply = [];
    await sync();
    [bench] = await history(a);
    expect(bench.days.map((d: { topWeight: number }) => d.topWeight)).toEqual([90, 100]);

    expect((await history(a, '?from=2026-01-06&name=bench'))[0].days).toHaveLength(1);
    expect(await history(a, '?exerciseId=99')).toEqual([]);
    expect(await history(b)).toEqual([]);
    expect((await request(app).get('/api/v1/lyfta/history?from=bad').set('Authorization', a)).status).toBe(422);
  });

  it('keeps exercise images and programs per account; a sync without image keeps the saved one', async () => {
    const a = await user(3);
    const b = await user(4);
    const sync = (image?: string) => {
      reply = [{ id: 1, workout_perform_date: '2026-01-05T05:00:00Z', exercises: [1, 2].map(() => ({ exercise_id: 2, excercise_name: 'Bench', exercise_image: image, sets: [] })) }];
      return request(app).post('/api/v1/lyfta/workouts').set('Authorization', a).send({ apiKey: 'k', from: '2026-01-01', to: '2026-01-31' });
    };
    const library = async (who: string) => (await request(app).get('/api/v1/lyfta/library').set('Authorization', who)).body.data;
    const put = (path: string, body: object) => request(app).put(`/api/v1/lyfta/${path}`).set('Authorization', a).send(body);

    expect((await sync('https://img.example.test/bench.png')).status).toBe(200);
    expect((await sync()).status).toBe(200);
    expect((await library(a)).images).toEqual({ Bench: 'https://img.example.test/bench.png' });

    const programs = [{ name: 'Push', day: 'จันทร์', items: [{ name: 'Bench', sets: 4, group: 'อก' }, { name: 'Run', mins: '' }] }];
    expect((await put('programs', { programs })).status).toBe(204);
    expect((await library(a)).programs).toEqual(programs);
    expect((await put('programs', { programs: [{ name: '', day: '', items: [] }] })).status).toBe(422);
    expect((await put('exercises', { exercises: [{ name: 'X', image: 'http://insecure.test/x.png' }] })).status).toBe(422);
    expect((await put('exercises', { exercises: [{ name: 'Squat', image: 'https://img.example.test/squat.png' }] })).status).toBe(204);
    expect(Object.keys((await library(a)).images).sort()).toEqual(['Bench', 'Squat']);
    expect(await library(b)).toEqual({ programs: [], images: {} });
  });
});
