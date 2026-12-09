import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/env.js';
import { createAuthController } from './controllers/auth.controller.js';
import { createAgentsController } from './controllers/agents.controller.js';
import { createFinanceController } from './controllers/finance.controller.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createAgentsRouter } from './routes/agents.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createMeRouter } from './routes/me.routes.js';
import { createFinanceRouter } from './routes/finance.routes.js';
import { createLyftaRouter } from './routes/lyfta.routes.js';
import { createGoalsRouter } from './routes/goals.routes.js';
import { createGoalsController } from './controllers/goals.controller.js';
import { createBoardController } from './controllers/board.controller.js';
import { createBoardRouter } from './routes/board.routes.js';
import { createAuthService } from './services/auth.service.js';
import type { GoogleVerifier } from './services/google.service.js';

export interface AppDeps {
  googleVerifier: GoogleVerifier;
  /** Default true. Tests disable it because limiters are in-memory singletons shared by all requests. */
  rateLimit?: boolean;
  /** Number of trusted proxy hops. Default: 1 in production (one reverse proxy), none otherwise. */
  trustProxy?: number | false;
}

export function createApp(deps: AppDeps): express.Express {
  const app = express();
  // Never `true`: that lets clients spoof X-Forwarded-For and dodge IP rate limits.
  app.set('trust proxy', deps.trustProxy ?? (config.NODE_ENV === 'production' ? 1 : false));
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGINS }));
  // Must precede the global parser: body-parser skips already-parsed requests, so other routes keep 10kb.
  app.use('/api/v1/agents', express.json({ limit: '128kb' }));
  app.use('/api/v1/board', express.json({ limit: '128kb' })); // worst valid card ~69kb (board-design B11)
  app.use('/api/v1/goals/:id/steps/order', express.json({ limit: '1mb' })); // lists every step id; step count is unlimited
  app.use(['/api/v1/lyfta/programs', '/api/v1/lyfta/exercises'], express.json({ limit: '1mb' }));
  app.use(express.json({ limit: '10kb' }));

  const controller = createAuthController(createAuthService({ googleVerifier: deps.googleVerifier }));
  app.get('/api/v1/health', (_req, res) => { res.json({ data: { status: 'ok' } }); });
  app.use('/api/v1/auth', createAuthRouter(controller, deps.rateLimit ?? true));
  app.use('/api/v1/me', createMeRouter(controller));
  app.use('/api/v1/lyfta', createLyftaRouter());
  app.use('/api/v1/finance', createFinanceRouter(createFinanceController(), deps.rateLimit ?? true));
  app.use('/api/v1/agents', createAgentsRouter(createAgentsController(), deps.rateLimit ?? true));
  app.use('/api/v1/goals', createGoalsRouter(createGoalsController(), deps.rateLimit ?? true));
  app.use('/api/v1/board', createBoardRouter(createBoardController(), deps.rateLimit ?? true));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
