import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { Router, type RequestHandler } from 'express';
import type { GoalsController } from '../controllers/goals.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { uuidParam } from '../middleware/validateQuery.js';
import { goalCreate, goalUpdate, stepCreate, stepReorder, stepUpdate } from '../schemas/goals.schemas.js';
import { AppError } from '../utils/AppError.js';

const perUser = (limit: number) => rateLimit({
  windowMs: 60_000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip ?? ''),
  handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stepParam: RequestHandler = (req, _res, next) =>
  next(UUID.test(String(req.params.stepId)) ? undefined : new AppError(404, 'NOT_FOUND', 'Not found'));

export function createGoalsRouter(c: GoalsController, limited = true): Router {
  const r = Router();
  r.use(authenticate);
  if (limited) {
    const reads = perUser(600);
    const writes = perUser(240);
    r.use((req, res, next) => (req.method === 'GET' ? reads : writes)(req, res, next));
  }
  r.post('/', validate(goalCreate), c.create);
  r.get('/', c.list);
  r.get('/:id', uuidParam, c.get);
  r.put('/:id', uuidParam, validate(goalUpdate), c.update);
  r.delete('/:id', uuidParam, c.remove);
  r.post('/:id/steps', uuidParam, validate(stepCreate), c.addStep);
  r.put('/:id/steps/order', uuidParam, validate(stepReorder), c.reorder); // before /:stepId
  r.put('/:id/steps/:stepId', uuidParam, stepParam, validate(stepUpdate), c.updateStep);
  r.delete('/:id/steps/:stepId', uuidParam, stepParam, c.removeStep);
  return r;
}
