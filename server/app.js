import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { invitations } from './services/invitations.js';
import helmet from 'helmet';
import cors from 'cors';
import { handleError, sendError } from './middleware/errors.js';
import { authRouter } from './routes/auth.js';
import { security } from './middleware/security.js';
import { taskRouter } from './routes/tasks.js';
import { projectRouter } from './routes/projects.js';
import { discussionRouter } from './routes/discussions.js';
import { aiRouter } from './routes/ai.js';

const apiRoutes = [
  '/health', '/auth/csrf-token', '/auth/register', '/auth/login', '/auth/me', '/auth/logout',
  '/tasks', '/tasks/stats', '/projects', '/ai/description', '/ai/breakdown',
];

function logRequest(req, res, next) {
  const start = performance.now();
  const path = req.path.toLowerCase().replace(/\/$/, '');
  const detail = /^\/(tasks|projects)\/[^/]+$/.exec(path);
  const route = apiRoutes.find(name => name === path) ?? (detail ? `/${detail[1]}/:id` : '/unknown');
  res.once('finish', () => {
    const elapsed = Math.round(performance.now() - start);
    console.info(`${req.method} /api${route} ${res.statusCode} ${elapsed}ms`);
  });
  next();
}

export function createApp({ clientOrigin, isReady, jwtSecret, production = false, ai, mail }) {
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
    const invites = invitations({ clientOrigin, jwtSecret, ...mail });
    app.use('/api/auth', guards.protect, authRouter({ ...guards, welcome: invites.welcome }));
    app.use('/api/tasks', guards.protect, guards.authenticate, taskRouter);
    app.use('/api/projects/:projectId/discussions', guards.protect, guards.authenticate, discussionRouter);
    app.use('/api/projects', guards.protect, guards.authenticate, (req, res, next) => {
      req.invites = invites;
      next();
    }, projectRouter);
    app.post('/api/invitations/accept', guards.protect, guards.authenticate, rateLimit({
      windowMs: 15 * 60_000, limit: 40, legacyHeaders: false,
      handler: (req, res) => sendError(res, 429, 'RATE_LIMITED', 'Try again later.'),
    }), invites.accept);
    app.use('/api/ai', guards.protect, guards.authenticate, aiRouter(ai));
  }
  const notFound = (req, res) => sendError(res, 404, 'NOT_FOUND', 'Route not found.');
  app.use('/api', notFound);

  const dist = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
  const index = path.join(dist, 'index.html');
  if (existsSync(index)) {
    app.use(express.static(dist));
    app.use((req, res, next) => req.method === 'GET' ? res.sendFile(index) : next());
  }
  app.use(notFound);
  app.use(handleError);
  return app;
}
