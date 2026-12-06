import type { RequestHandler } from 'express';
import { verifyAccessToken } from '../services/token.service.js';
import { AppError } from '../utils/AppError.js';

declare global {
  namespace Express {
    interface Request { userId?: string }
  }
}

export const authenticate: RequestHandler = (req, _res, next) => {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  try {
    if (!m) throw new Error('missing');
    req.userId = verifyAccessToken(m[1]);
    next();
  } catch {
    next(new AppError(401, 'UNAUTHORIZED', 'Unauthorized'));
  }
};
