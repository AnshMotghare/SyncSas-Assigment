import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { handleError, sendError } from './middleware/errors.js';
import { authRouter } from './routes/auth.js';
import { security } from './middleware/security.js';
import { taskRouter } from './routes/tasks.js';
import { aiRouter } from './routes/ai.js';

const apiRoutes = [
  '/health', '/auth/csrf-token', '/auth/register', '/auth/login', '/auth/me', '/auth/logout',
  '/tasks', '/tasks/stats', '/ai/description', '/ai/breakdown',
];

function logRequest(req, res, next) {
  const start = performance.now();
  const path = req.path.toLowerCase().replace(/\/$/, '');
  const route = apiRoutes.find(name => name === path) ?? (/^\/tasks\/[^/]+$/.test(path) ? '/tasks/:id' : '/unknown');
  res.once('finish', () => {
    const elapsed = Math.round(performance.now() - start);
    console.info(`${req.method} /api${route} ${res.statusCode} ${elapsed}ms`);
  });
  next();
}

export function createApp({ clientOrigin, isReady, jwtSecret, production = false, ai }) {
  const app = express();
  if (!production) app.use('/api', logRequest);
  app.use(helmet());
  app.use(cors({ origin: [clientOrigin], credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!isReady()) return sendError(res, 503, 'NOT_READY', 'Service unavailable.');
    res.json({ success: true, data: { status: 'ok' } });
  });

  if (jwtSecret) {
    const guards = security({ clientOrigin, jwtSecret, production });
    app.use('/api/auth', guards.protect, authRouter(guards));
    app.use('/api/tasks', guards.protect, guards.authenticate, taskRouter);
    app.use('/api/ai', guards.protect, guards.authenticate, aiRouter(ai));
  }
  app.use((req, res) => sendError(res, 404, 'NOT_FOUND', 'Route not found.'));
  app.use(handleError);
  return app;
}
