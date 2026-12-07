import { describe, expect, it, vi } from 'vitest';
import { getDays, getProgress, getWorkouts } from '../../src/services/lyfta.service.js';

const resp = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const pages = (...ps: unknown[][]) => vi.fn(async (url: any) => {
  const p = Number(new URL(String(url)).searchParams.get('page'));
  return resp({ total_pages: ps.length, workouts: ps[p - 1] });
});
const ex = (id: number, name: string, sets: [string, string, boolean][]) => ({
  exercise_id: id, excercise_name: name, exercise_type: 'weight_reps',
  sets: sets.map(([weight, reps, c]) => ({ weight, reps, is_completed: c })),
});
const w = (id: number, at: string, exercises: unknown[] = [], extra = {}) =>
  ({ id, title: 't', workout_perform_date: at, body_weight: '70', exercises, ...extra });

describe('getWorkouts', () => {
  it('returns per-set weights, ids/type/bodyWeight and filters by Bangkok date', async () => {
    const e = ex(2, 'Bench', [['80', '5', true], ['', '3', false]]);
    // 17:05Z = 00:05 next day in Bangkok -> 2026-08-21; 10:00Z -> 2026-08-20
    const r = await getWorkouts('k', '2026-08-21', '2026-08-21', pages([w(1, '2026-08-20T17:05:00.000Z', [e]), w(2, '2026-08-20T10:00:00.000Z')]) as any);
    expect(r.map((x) => x.id)).toEqual([1]);
    expect(r[0].bodyWeight).toBe(70);
    expect(r[0].exercises[0]).toMatchObject({ exerciseId: 2, name: 'Bench', type: 'weight_reps', image: null }); // no exercise_image -> null
    expect(r[0].exercises[0].sets).toEqual([{ weight: 80, reps: 5, completed: true }, { weight: null, reps: 3, completed: false }]);
  });
  it('2026-12-05T18:30Z lands on Dec 6 Bangkok; request is padded by a day', async () => {
    const f = pages([w(1, '2026-12-05T18:30:00.000Z')]);
    expect(await getWorkouts('k', '2026-12-06', '2026-12-06', f as any)).toHaveLength(1);
    expect(await getWorkouts('k', '2026-12-05', '2026-12-05', f as any)).toHaveLength(0);
    const q = new URL(String(f.mock.calls[0][0])).searchParams;
    expect([q.get('from'), q.get('to')]).toEqual(['2026-12-05', '2026-12-07']);
  });
  it('parses sets defensively', async () => {
    const e = ex(1, 'X', [['7.5', '8', true], ['abc', '8', true], ['', '', true]]);
    (e.sets as any[]).push({ reps: '1' }, null);
    const r = await getWorkouts('k', '2026-01-01', '2026-01-01', pages([w(1, '2026-01-01T05:00:00Z', [e])]) as any);
    expect(r[0].exercises[0].sets.map((s) => s.weight)).toEqual([7.5, null, null, null]);
  });
  it('skips malformed workouts instead of failing', async () => {
    const f = pages([null, 'x', { id: 1 }, w(2, 'not-a-date'), w(3, '2026-01-01T05:00:00Z')]);
    expect((await getWorkouts('k', '2026-01-01', '2026-01-01', f as any)).map((x) => x.id)).toEqual([3]);
  });
  it('follows pagination and caps at 10 pages', async () => {
    const f3 = pages([], [], []);
    await getWorkouts('k', '2026-01-01', '2026-01-01', f3 as any);
    expect(f3).toHaveBeenCalledTimes(3);
    const f = vi.fn(async () => resp({ total_pages: 50, workouts: [] }));
    await getWorkouts('k', '2026-01-01', '2026-01-01', f as any);
    expect(f).toHaveBeenCalledTimes(10);
  });
  it('sends the key only as a Bearer header, never in the URL', async () => {
    const f = pages([]);
    await getWorkouts('SECRET-KEY', '2026-01-01', '2026-01-01', f as any);
    const [url, init] = f.mock.calls[0] as any;
    expect(String(url)).not.toContain('SECRET-KEY');
    expect(url).toMatch(/^https:\/\/my\.lyfta\.app\/api\/v1\/workouts\?/);
    expect(init.headers.Authorization).toBe('Bearer SECRET-KEY');
    expect(init.redirect).toBe('error');
  });
  it.each([[401, 400, 'LYFTA_INVALID_KEY'], [403, 400, 'LYFTA_INVALID_KEY'], [429, 503, 'LYFTA_RATE_LIMITED'], [500, 502, 'LYFTA_ERROR']])(
    'maps upstream %i', async (up, status, code) => {
      await expect(getWorkouts('k', '2026-01-01', '2026-01-01', (async () => new Response('', { status: up })) as any))
        .rejects.toMatchObject({ status, code });
    });
  it('maps timeout/network error and bad JSON to 502 without leaking the key', async () => {
    const boom = (async () => { throw new Error('socket k-SECRET'); }) as any;
    const e = await getWorkouts('k-SECRET', '2026-01-01', '2026-01-01', boom).catch((x) => x);
    expect(e).toMatchObject({ status: 502, code: 'LYFTA_ERROR' });
    expect(e.message).not.toContain('SECRET');
    await expect(getWorkouts('k', '2026-01-01', '2026-01-01', (async () => new Response('<html>')) as any))
      .rejects.toMatchObject({ status: 502 });
  });
  it('never logs the key', async () => {
    const spies = (['log', 'error', 'warn', 'info'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await getWorkouts('SECRET-KEY', '2026-01-01', '2026-01-01', (async () => new Response('', { status: 500 })) as any).catch(() => {});
    spies.forEach((s) => { expect(JSON.stringify(s.mock.calls)).not.toContain('SECRET-KEY'); s.mockRestore(); });
  });
});

describe('weight units', () => {
  const bench = ex(1, 'Bench', [['70', '8', true]]); // kg: 560
  const row = ex(2, 'Cable Row', [['218.26', '11', true]]); // lb: 99 kg
  const curl = ex(3, 'Hammer Curl', [['7.5', '10', true]]); // kg, two dumbbells: 150
  const weights = async (extra: object) =>
    (await getWorkouts('k', '2026-01-01', '2026-01-02', pages([w(1, '2026-01-01T05:00:00Z', [bench, row, curl], extra)])))[0]!
      .exercises.map((e) => e.sets[0]!.weight);

  it('converts the exercises that total_volume shows were logged in pounds', async () => {
    const total_volume = 560 + 218.26 * 11 * 0.45359237 + 150;
    expect(await weights({ weight_unit: 'kg', total_volume: Math.round(total_volume * 10) / 10 })).toEqual([70, 99, 7.5]);
  });
  it('keeps the numbers as sent when nothing adds up, or without a kg account unit', async () => {
    expect(await weights({ weight_unit: 'kg', total_volume: 1 })).toEqual([70, 218.26, 7.5]);
    expect(await weights({ total_volume: 1799.1 })).toEqual([70, 218.26, 7.5]);
  });
});

describe('getDays', () => {
  it('groups by Bangkok date ascending with totals', async () => {
    const f = pages([
      w(2, '2026-01-02T05:00:00Z', [ex(1, 'A', [['10', '10', true]])]),
      w(1, '2026-01-01T05:00:00Z', [ex(1, 'A', [['100', '5', true], ['100', '5', false], ['', '5', true]])]),
      w(3, '2026-01-01T08:00:00Z', [ex(2, 'B', [['20', '10', true]])]),
    ]);
    const d = await getDays('k', '2026-01-01', '2026-01-02', f as any);
    expect(d.map((x) => x.date)).toEqual(['2026-01-01', '2026-01-02']);
    expect(d[0].workouts.map((x) => x.id)).toEqual([1, 3]);
    expect(d[0].totals).toEqual({ exercises: 2, completedSets: 3, volume: 700 });
  });
});

describe('getProgress', () => {
  const f = () => pages([
    w(1, '2026-01-01T02:00:00Z', [ex(7, 'Bench Press', [['80', '5', true], ['60', '10', true], ['100', '1', false]])]),
    w(2, '2026-01-01T09:00:00Z', [ex(7, 'Bench Press', [['80', '6', true]])]), // same day -> merged
    w(3, '2026-01-03T05:00:00Z', [ex(7, 'Bench Press', [['85', '3', true]]), ex(9, 'Plank', [['', '', true]])]),
  ]) as any;
  it('merges same-day workouts; Epley and volume; ignores incomplete sets', async () => {
    const r = await getProgress('k', '2026-01-01', '2026-01-31', { exerciseId: 7 }, f());
    expect(r.exercise).toEqual({ id: 7, name: 'Bench Press' });
    expect(r.unit).toBeNull();
    expect(r.points[0]).toEqual({ date: '2026-01-01', topWeight: 80, bestSetReps: 6, estimated1RM: 96, volume: 400 + 600 + 480, sets: 3 });
    expect(r.points[1]).toMatchObject({ date: '2026-01-03', topWeight: 85, estimated1RM: 93.5 });
    expect(r.best).toEqual({ date: '2026-01-01', topWeight: 80, estimated1RM: 96 });
  });
  it('finds by name case-insensitively', async () => {
    expect((await getProgress('k', '2026-01-01', '2026-01-31', { name: ' bench press ' }, f())).points).toHaveLength(2);
  });
  it('unknown or duration-only exercise gives empty points, not an error', async () => {
    const u = await getProgress('k', '2026-01-01', '2026-01-31', { exerciseId: 999 }, f());
    expect(u).toMatchObject({ exercise: { id: 999, name: null }, points: [], best: null });
    expect((await getProgress('k', '2026-01-01', '2026-01-31', { exerciseId: 9 }, f())).points).toEqual([]);
  });
});
