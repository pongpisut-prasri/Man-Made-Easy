import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { validateQuery } from '../middleware/validateQuery.js';
import { dbHistoryStore, type HistoryStore } from '../repositories/lyftaHistory.repo.js';
import { dbLibraryStore, type LibraryStore } from '../repositories/lyftaLibrary.repo.js';
import { createDbKeyStore, type KeyStore } from '../services/lyftaKey.service.js';
import { getDays, getProgress, getWorkouts, toExerciseDays, toHistory } from '../services/lyfta.service.js';
import { AppError } from '../utils/AppError.js';
import { exercisesBody, historyQuery, keyBody, programsBody, progressBody, rangeBody } from '../validators/lyfta.validator.js';

export interface LyftaRouterOpts {
  /** Injected in tests so Lyfta is never called for real. */
  fetch?: typeof fetch;
  /** Requests per minute per user. Default 10. */
  limitPerMin?: number;
  /** Per-user key storage (lyfta_user_mapping). Injected in tests. */
  keys?: KeyStore;
  /** Saved exercise days (lyfta_exercise_days). Injected in tests. */
  history?: HistoryStore;
  /** Exercise images and workout programs. Injected in tests. */
  library?: LibraryStore;
}

// POST (not GET) so the API key never lands in URLs/logs. The key comes from the body or, if omitted, from the user's saved key.
export const createLyftaRouter = (opts: LyftaRouterOpts = {}): Router => {
  const f = opts.fetch;
  const keys = opts.keys ?? createDbKeyStore();
  const history = opts.history ?? dbHistoryStore;
  const library = opts.library ?? dbLibraryStore;
  const keyFor = async (userId: string, given?: string) => {
    const k = given ?? await keys.get(userId);
    if (!k) throw new AppError(400, 'LYFTA_NO_KEY', 'No Lyfta API key: send apiKey or save one first');
    return k;
  };
  const dbOnly = ['GET /history', 'GET /library', 'PUT /programs', 'PUT /exercises'];
  const saveLimiter = rateLimit({
    windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => `user:${req.userId}`,
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
  });
  // Per user (not IP) so one user cannot burn the shared Lyfta quota. In-memory: single instance only.
  const limiter = rateLimit({
    windowMs: 60_000, limit: opts.limitPerMin ?? 10, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => `user:${req.userId}`,
    skip: (req) => dbOnly.includes(`${req.method} ${req.path}`), // our DB only, no Lyfta quota
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
  });
  const r = Router();
  r.use(authenticate, limiter); // every lyfta route: auth first, then per-user limit

  r.post('/workouts', validate(rangeBody), async (req, res) => {
    const { from, to } = req.body;
    const apiKey = await keyFor(req.userId!, req.body.apiKey);
    const workouts = await getWorkouts(apiKey, from, to ?? from, f);
    await history.save(req.userId!, toExerciseDays(workouts));
    await library.saveExercises(req.userId!, workouts.flatMap((w) => w.exercises).flatMap((e) => (e.name ? [{ name: e.name, image: e.image }] : [])));
    res.json({ data: { workouts } });
  });
  r.post('/days', validate(rangeBody), async (req, res) => {
    const { from, to } = req.body;
    const apiKey = await keyFor(req.userId!, req.body.apiKey);
    res.json({ data: { days: await getDays(apiKey, from, to ?? from, f) } });
  });
  r.post('/progress', validate(progressBody), async (req, res) => {
    const { from, to, exerciseId, name } = req.body;
    const apiKey = await keyFor(req.userId!, req.body.apiKey);
    const data = await getProgress(apiKey, from, to, { exerciseId, name }, f);
    res.json({ data, ...(data.points.length === 0 && { meta: { message: 'No numeric completed sets for this exercise in range' } }) });
  });

  r.get('/history', validateQuery(historyQuery), async (req, res) => {
    res.json({ data: { exercises: toHistory(await history.find(req.userId!, res.locals.query)) } });
  });

  r.get('/library', async (req, res) => { res.json({ data: await library.get(req.userId!) }); });
  r.put('/programs', saveLimiter, validate(programsBody), async (req, res) => { await library.savePrograms(req.userId!, req.body.programs); res.status(204).end(); });
  r.put('/exercises', saveLimiter, validate(exercisesBody), async (req, res) => { await library.saveExercises(req.userId!, req.body.exercises); res.status(204).end(); });

  // The key is never returned after saving: GET only says whether one exists.
  r.get('/key', async (req, res) => { res.json({ data: { saved: (await keys.get(req.userId!)) !== null } }); });
  r.put('/key', validate(keyBody), async (req, res) => { await keys.set(req.userId!, req.body.apiKey); res.json({ data: { saved: true } }); });
  r.delete('/key', async (req, res) => { await keys.remove(req.userId!); res.status(204).end(); });
  return r;
};
