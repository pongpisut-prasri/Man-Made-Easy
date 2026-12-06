import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../utils/AppError.js';

/** Validates req.body against a zod schema and replaces it with the parsed value. Fails with 422. */
export const validate = (schema: ZodType): RequestHandler => (req, _res, next) => {
  const r = schema.safeParse(req.body);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new AppError(422, 'VALIDATION_ERROR', 'Invalid request', details));
  }
  req.body = r.data;
  next();
};
