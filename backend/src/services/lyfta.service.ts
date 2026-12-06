import { AppError } from '../utils/AppError.js';

const BASE = 'https://my.lyfta.app/api/v1/workouts'; // fixed base: no user-supplied URL (no SSRF)
const TZ = 'Asia/Bangkok';
const MAX_PAGES = 10; // shortcut: 1000 workouts per request, raise if ranges get long

export interface LyftaSet { weight: number | null; reps: number | null; completed: boolean }
export interface LyftaExercise { exerciseId: number | null; name: string; type: string | null; sets: LyftaSet[] }
export interface LyftaWorkout {
  id: number; title: string; date: string; performedAt: string; bodyWeight: number | null;
  exercises: LyftaExercise[];
}
export interface LyftaDay {
  date: string; workouts: LyftaWorkout[];
  totals: { exercises: number; completedSets: number; volume: number };
}
export interface ProgressPoint {
  date: string; topWeight: number; bestSetReps: number; estimated1RM: number; volume: number; sets: number;
}

type Fetch = typeof fetch;
type Obj = Record<string, any>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (s: unknown) => {
  if (typeof s !== 'string' && typeof s !== 'number') return null;
  if (typeof s === 'string' && s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const str = (s: unknown) => (typeof s === 'string' ? s : null);
const round1 = (n: number) => Math.round(n * 10) / 10;
const localDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
const shift = (ymd: string, days: number) => new Date(Date.parse(ymd) + days * 864e5).toISOString().slice(0, 10);

function mapWorkout(w: unknown, from: string, to: string): LyftaWorkout | null {
  if (!isObj(w)) return null;
  const at = str(w.workout_perform_date);
  const id = num(w.id);
  if (!at || id === null || Number.isNaN(Date.parse(at))) return null; // malformed: skip, not 500
  const date = localDate(at);
  if (date < from || date > to) return null;
  const exercises = (Array.isArray(w.exercises) ? w.exercises : []).filter(isObj).map((e): LyftaExercise => ({
    exerciseId: num(e.exercise_id),
    name: str(e.excercise_name) ?? '', // Lyfta's own spelling
    type: str(e.exercise_type),
    sets: (Array.isArray(e.sets) ? e.sets : []).filter(isObj)
      .map((s) => ({ weight: num(s.weight), reps: num(s.reps), completed: s.is_completed === true })),
  }));
  return { id, title: str(w.title) ?? '', date, performedAt: at, bodyWeight: num(w.body_weight), exercises };
}

async function fetchPage(apiKey: string, q: URLSearchParams, f: Fetch): Promise<Obj> {
  let res: Response;
  try {
    res = await f(`${BASE}?${q}`, {
      headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(10_000), redirect: 'error',
    });
  } catch {
    throw new AppError(502, 'LYFTA_ERROR', 'Could not reach Lyfta'); // never echo the underlying error
  }
  if (res.status === 401 || res.status === 403) throw new AppError(400, 'LYFTA_INVALID_KEY', 'Lyfta API key was rejected');
  if (res.status === 429) throw new AppError(503, 'LYFTA_RATE_LIMITED', 'Lyfta rate limit hit, try again later');
  if (!res.ok) throw new AppError(502, 'LYFTA_ERROR', `Lyfta returned ${res.status}`);
  try {
    const body = await res.json();
    if (isObj(body)) return body;
  } catch { /* fall through */ }
  throw new AppError(502, 'LYFTA_ERROR', 'Unexpected response from Lyfta');
}

/** Workouts whose Bangkok calendar date is in [from, to]. Lyfta filters by UTC day, so we pad ±1 day and re-filter. */
export async function getWorkouts(apiKey: string, from: string, to: string, f: Fetch = fetch): Promise<LyftaWorkout[]> {
  const out: LyftaWorkout[] = [];
  for (let page = 1, pages = 1; page <= Math.min(pages, MAX_PAGES); page++) {
    const q = new URLSearchParams({ from: shift(from, -1), to: shift(to, 1), limit: '100', page: String(page) });
    const body = await fetchPage(apiKey, q, f);
    const tp = num(body.total_pages);
    pages = tp !== null && tp >= 1 ? Math.floor(tp) : 1;
    for (const w of Array.isArray(body.workouts) ? body.workouts : []) {
      const m = mapWorkout(w, from, to);
      if (m) out.push(m);
    }
  }
  return out.sort((a, b) => a.performedAt.localeCompare(b.performedAt));
}

const usable = (s: LyftaSet): s is LyftaSet & { weight: number; reps: number } =>
  s.completed && s.weight !== null && s.reps !== null;

export async function getDays(apiKey: string, from: string, to: string, f?: Fetch): Promise<LyftaDay[]> {
  const days = new Map<string, LyftaDay>();
  for (const w of await getWorkouts(apiKey, from, to, f)) {
    const d = days.get(w.date) ?? { date: w.date, workouts: [], totals: { exercises: 0, completedSets: 0, volume: 0 } };
    d.workouts.push(w);
    for (const e of w.exercises) {
      d.totals.exercises++;
      for (const s of e.sets) {
        if (s.completed) d.totals.completedSets++;
        if (usable(s)) d.totals.volume += s.weight * s.reps;
      }
    }
    days.set(w.date, d);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

type UsableSet = LyftaSet & { weight: number; reps: number };

/** `sets` must be non-empty. */
function toPoint(date: string, sets: UsableSet[]): ProgressPoint {
  const top = sets.reduce((a, s) => (s.weight > a.weight || (s.weight === a.weight && s.reps > a.reps) ? s : a));
  return {
    date, topWeight: top.weight, bestSetReps: top.reps,
    estimated1RM: round1(Math.max(...sets.map((s) => s.weight * (1 + s.reps / 30)))), // Epley, display only
    volume: sets.reduce((v, s) => v + s.weight * s.reps, 0), sets: sets.length,
  };
}

export interface ExerciseDay { date: string; key: string; exerciseId: number | null; name: string; sets: LyftaSet[] }

/** One entry per (date, exercise); the same exercise done twice in a day is merged. */
export function toExerciseDays(workouts: LyftaWorkout[]): ExerciseDay[] {
  const out = new Map<string, ExerciseDay>();
  for (const w of workouts) {
    for (const e of w.exercises) {
      if (e.exerciseId === null && !e.name.trim()) continue; // nothing to identify it by
      const key = e.exerciseId !== null ? `id:${e.exerciseId}` : `name:${e.name.trim().toLowerCase()}`;
      const d = out.get(`${w.date} ${key}`) ?? { date: w.date, key, exerciseId: e.exerciseId, name: e.name, sets: [] };
      d.sets.push(...e.sets);
      out.set(`${w.date} ${key}`, d);
    }
  }
  return [...out.values()];
}

/** Saved days (oldest first) grouped per exercise; points are null-free, one per day with a numeric set (completed ones if any). */
export function toHistory(days: ExerciseDay[]) {
  const by = new Map<string, { exerciseId: number | null; name: string; days: (Partial<ProgressPoint> & { date: string; setList: LyftaSet[] })[] }>();
  for (const d of days) {
    const x = by.get(d.key) ?? { exerciseId: d.exerciseId, name: d.name, days: [] };
    x.name = d.name; // latest spelling wins
    // Real Lyfta data can flag every set is_completed=false for logged workouts: then count all numeric sets.
    const numeric = d.sets.filter((s): s is UsableSet => s.weight !== null && s.reps !== null);
    const done = numeric.filter((s) => s.completed);
    const sets = done.length ? done : numeric;
    x.days.push({ ...(sets.length ? toPoint(d.date, sets) : { date: d.date }), setList: d.sets });
    by.set(d.key, x);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface ProgressQuery { exerciseId?: number; name?: string }

export async function getProgress(apiKey: string, from: string, to: string, q: ProgressQuery, f?: Fetch) {
  const wanted = q.name?.trim().toLowerCase();
  const byDate = new Map<string, { sets: (LyftaSet & { weight: number; reps: number })[] }>();
  let found: { id: number | null; name: string } | null = null;
  for (const w of await getWorkouts(apiKey, from, to, f)) {
    for (const e of w.exercises) {
      if (q.exerciseId !== undefined ? e.exerciseId !== q.exerciseId : e.name.trim().toLowerCase() !== wanted) continue;
      found ??= { id: e.exerciseId, name: e.name };
      const p = byDate.get(w.date) ?? { sets: [] };
      p.sets.push(...e.sets.filter(usable)); // all completed sets: warm-up meaning of set_type_id unknown (L6)
      byDate.set(w.date, p);
    }
  }
  const points = [...byDate].filter(([, p]) => p.sets.length).map(([date, p]) => toPoint(date, p.sets))
    .sort((a, b) => a.date.localeCompare(b.date));
  const best = points.reduce<ProgressPoint | null>((a, p) => (!a || p.estimated1RM > a.estimated1RM ? p : a), null);
  return {
    exercise: found ?? { id: q.exerciseId ?? null, name: q.name ?? null },
    unit: null as null, // Lyfta unit unconfirmed (L3)
    points,
    best: best && { date: best.date, topWeight: best.topWeight, estimated1RM: best.estimated1RM },
  };
}
