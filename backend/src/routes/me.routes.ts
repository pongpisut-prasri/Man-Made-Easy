import { Router } from 'express';
import type { AuthController } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { themeInput } from '../schemas/me.schemas.js';

export const createMeRouter = (c: AuthController): Router => Router()
  .get('/', authenticate, c.me)
  .get('/theme', authenticate, c.getTheme)
  .put('/theme', authenticate, validate(themeInput), c.setTheme);
