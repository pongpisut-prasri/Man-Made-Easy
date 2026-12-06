import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/AppError.js';

/** Validates req.query (read-only in Express 5); the parsed value goes to res.locals.query. Fails with 422. */
export const validateQuery = (schema: ZodType): RequestHandler => (req, res, next) => {
  const r = schema.safeParse(req.query);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new AppError(422, 'VALIDATION_ERROR', 'Invalid request', details));
  }
  res.locals.query = r.data;
  next();
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed :id is indistinguishable from a missing row: 404. */
export const uuidParam: RequestHandler = (req, _res, next) =>
  next(UUID.test(String(req.params.id)) ? undefined : new AppError(404, 'NOT_FOUND', 'Not found'));
