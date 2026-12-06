import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { Router } from 'express';
import type { AgentsController } from '../controllers/agents.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { uuidParam, validateQuery } from '../middleware/validateQuery.js';
import { agentInput, agentListQuery } from '../schemas/agents.schemas.js';
import { AppError } from '../utils/AppError.js';

// Same per-user limiter as finance (runs after authenticate).
const perUser = (limit: number) => rateLimit({
  windowMs: 60_000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ?? ipKeyGenerator(req.ip ?? ''),
  handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
});

export function createAgentsRouter(c: AgentsController, limited = true): Router {
  const r = Router();
  r.use(authenticate);
  if (limited) {
    const reads = perUser(600);
    const writes = perUser(120);
    r.use((req, res, next) => (req.method === 'GET' ? reads : writes)(req, res, next));
  }
  r.post('/', validate(agentInput), c.create);
  r.get('/', validateQuery(agentListQuery), c.list);
  r.get('/:id', uuidParam, c.get);
  r.get('/:id/skill', uuidParam, c.skill);
  r.put('/:id', uuidParam, validate(agentInput), c.update);
  r.delete('/:id', uuidParam, c.remove);
  return r;
}
