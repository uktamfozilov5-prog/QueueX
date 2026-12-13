import cors from 'cors';
import express from 'express';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createScheduleRouter } from './routes/scheduleRoutes.js';

export function createApp({ db, corsOrigin = '*', normalizeNetlifyPath = false }) {
  const app = express();

  if (normalizeNetlifyPath) {
    app.use((req, _res, next) => {
      const queryIndex = req.url.indexOf('?');
      let pathname = queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
      const query = queryIndex === -1 ? '' : req.url.slice(queryIndex);
      const functionPrefix = '/.netlify/functions/api';

      if (pathname === functionPrefix || pathname.startsWith(`${functionPrefix}/`)) {
        pathname = pathname.slice(functionPrefix.length) || '/';
      }

      if (pathname !== '/api' && !pathname.startsWith('/api/')) {
        pathname = `/api${pathname}`;
      }

      req.url = `${pathname}${query}`;
      next();
    });
  }

  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());
  app.use('/avatars', express.static(resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend/public/avatars')));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'queuex-work-schedule' });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createScheduleRouter(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
