import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { Router } from 'express';
import type { FinanceController } from '../controllers/finance.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { uuidParam, validateQuery } from '../middleware/validateQuery.js';
import * as s from '../schemas/finance.schemas.js';
import { AppError } from '../utils/AppError.js';

// Per-user limits (in-memory, single instance like the auth limiters). Runs after authenticate.
const perUser = (limit: number) => rateLimit({
  windowMs: 60_000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip ?? ''),
  handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
});

export function createFinanceRouter(c: FinanceController, limited = true): Router {
  const r = Router();
  r.use(authenticate);
  if (limited) {
    const reads = perUser(600);
    const writes = perUser(120);
    r.use((req, res, next) => (req.method === 'GET' ? reads : writes)(req, res, next));
  }

  r.get('/categories', c.listCategories);
  r.post('/categories', validate(s.categoryCreate), c.createCategory);
  r.patch('/categories/:id', uuidParam, validate(s.categoryPatch), c.updateCategory);
  r.delete('/categories/:id', uuidParam, c.deleteCategory);

  r.get('/fixed-costs', validateQuery(s.monthQuery), c.listFixed);
  r.post('/fixed-costs', validate(s.fixedCreate), c.createFixed);
  r.patch('/fixed-costs/:id', uuidParam, validate(s.fixedPatch), c.updateFixed);
  r.delete('/fixed-costs/:id', uuidParam, c.deleteFixed);

  r.get('/extra-expenses', validateQuery(s.monthQuery), c.listExtras);
  r.post('/extra-expenses', validate(s.extraCreate), c.createExtra);
  r.patch('/extra-expenses/:id', uuidParam, validate(s.extraPatch), c.updateExtra);
  r.delete('/extra-expenses/:id', uuidParam, c.deleteExtra);

  r.get('/charts/spending-by-category', validateQuery(s.monthQuery), c.spendingChart);
  r.get('/charts/extra-by-name', validateQuery(s.extraChartQuery), c.extraChart);
  return r;
}
