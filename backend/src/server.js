import { createApp } from './app.js';
import { env } from './config/env.js';
import { createRuntimeDb } from './db/pool.js';

const db = await createRuntimeDb();
const app = createApp({ db, corsOrigin: env.corsOrigin });

const server = app.listen(env.port, () => {
  console.log(
    `QueueX Work Schedule API running on http://localhost:${env.port} (db: ${db.mode})`
  );
});

function shutdown() {
  server.close(async () => {
    await db.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
