import serverless from 'serverless-http';
import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { createRuntimeDb } from '../../src/db/pool.js';

export function createNetlifyHandler(db) {
  const app = createApp({
    db,
    corsOrigin: env.corsOrigin,
    normalizeNetlifyPath: true,
  });

  return serverless(app);
}

let handlerPromise;

export async function handler(event, context) {
  if (process.env.USE_PGLITE === 'true') {
    throw new Error('Netlify requires a shared PostgreSQL database; disable USE_PGLITE');
  }

  if (!process.env.NETLIFY_DB_URL && !process.env.DATABASE_URL) {
    throw new Error('Missing Netlify PostgreSQL connection (NETLIFY_DB_URL or DATABASE_URL)');
  }

  for (const name of ['JWT_SECRET', 'ADMIN_SECRET_PASSWORD']) {
    if (!process.env[name]) {
      throw new Error(`Missing required Netlify environment variable: ${name}`);
    }
  }

  if (!handlerPromise) {
    handlerPromise = createRuntimeDb()
      .then(createNetlifyHandler)
      .catch((error) => {
        handlerPromise = undefined;
        throw error;
      });
  }

  return (await handlerPromise)(event, context);
}
