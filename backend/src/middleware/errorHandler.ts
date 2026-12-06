import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

export const notFound: RequestHandler = (_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Not found'));

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let e: AppError;
  if (err instanceof AppError) e = err;
  else if (err?.type === 'entity.parse.failed') e = new AppError(422, 'VALIDATION_ERROR', 'Invalid JSON body');
  else if (err?.type === 'entity.too.large') e = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Payload too large');
  else {
    console.error('Unhandled error:', err?.name, err?.message); // no stack/body/tokens to client or log
    e = new AppError(500, 'INTERNAL', 'Internal server error');
  }
  res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.details && { details: e.details }) } });
};
