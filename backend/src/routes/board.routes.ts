import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { Router, type RequestHandler } from 'express';
import type { BoardController } from '../controllers/board.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { uuidParam } from '../middleware/validateQuery.js';
import { boardImport, cardCreate, cardMove, cardUpdate, projectCreate, projectUpdate } from '../schemas/board.schemas.js';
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
const cardParam: RequestHandler = (req, _res, next) =>
  next(UUID.test(String(req.params.cardId)) ? undefined : new AppError(404, 'NOT_FOUND', 'Not found'));

export function createBoardRouter(c: BoardController, limited = true): Router {
  const r = Router();
  r.use(authenticate);
  if (limited) {
    const reads = perUser(600);
    const writes = perUser(240);
    r.use((req, res, next) => (req.method === 'GET' ? reads : writes)(req, res, next));
  }
  r.post('/import', validate(boardImport), c.import); // literal before /projects/:id
  r.get('/projects', c.list);
  r.post('/projects', validate(projectCreate), c.create);
  r.get('/projects/:id', uuidParam, c.get);
  r.put('/projects/:id', uuidParam, validate(projectUpdate), c.update);
  r.delete('/projects/:id', uuidParam, c.remove);
  r.post('/projects/:id/cards', uuidParam, validate(cardCreate), c.createCard);
  r.put('/projects/:id/cards/:cardId', uuidParam, cardParam, validate(cardUpdate), c.updateCard);
  r.post('/projects/:id/cards/:cardId/move', uuidParam, cardParam, validate(cardMove), c.moveCard);
  r.delete('/projects/:id/cards/:cardId', uuidParam, cardParam, c.removeCard);
  return r;
}
