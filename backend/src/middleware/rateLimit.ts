import rateLimit, { ipKeyGenerator, type Options } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

const make = (opts: Partial<Options>) =>
  rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
    ...opts,
  });

// In-memory store (D11): single instance only. Requires correct `trust proxy` in app.ts.
export const authLimiter = make({ windowMs: 15 * 60_000, limit: 50 });

// Per-email failure limiter for login: 5 failed attempts / 15 min; successful requests are not counted.
export const loginEmailLimiter = make({
  windowMs: 15 * 60_000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `email:${email}` : ipKeyGenerator(req.ip ?? '');
  },
});
