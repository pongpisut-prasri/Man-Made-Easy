import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AuthController } from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { authLimiter, loginEmailLimiter } from '../middleware/rateLimit.js';
import { isPasswordTooLong } from '../services/password.service.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const refreshBody = z.object({ refreshToken: z.string().min(1).max(512) });

const registerBody = z.object({
  email,
  password: z.string().min(8).refine((p) => !isPasswordTooLong(p), 'must be at most 72 bytes'),
  displayName: z.string().trim().min(1).max(100).optional(),
});
const loginBody = z.object({ email, password: z.string().min(1).max(1024) });
const googleBody = z.object({ idToken: z.string().min(1).max(8192) });

const pass: RequestHandler = (_req, _res, next) => next();

export function createAuthRouter(c: AuthController, rateLimited: boolean): Router {
  const limit = rateLimited ? authLimiter : pass;
  const emailLimit = rateLimited ? loginEmailLimiter : pass;
  const r = Router();
  r.post('/register', limit, validate(registerBody), c.register);
  r.post('/login', limit, emailLimit, validate(loginBody), c.login);
  r.post('/google', limit, validate(googleBody), c.google);
  r.post('/refresh', limit, validate(refreshBody), c.refresh);
  r.post('/logout', validate(refreshBody), c.logout);
  return r;
}
