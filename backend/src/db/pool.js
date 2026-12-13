import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;
const backendDirectories = [
  resolve(process.cwd(), 'backend'),
  process.cwd(),
  resolve(process.cwd(), '..'),
  resolve(process.cwd(), '../..'),
  resolve(process.cwd(), '../../..'),
];
const backendDirectory =
  backendDirectories.find((directory) => existsSync(resolve(directory, 'migrations'))) ||
  process.cwd();
const migrationsDir = resolve(backendDirectory, 'migrations');

export function createPool(connectionString = env.databaseUrl) {
  return new Pool({ connectionString });
}

async function acquirePgliteLock(dataDir) {
  if (dataDir === 'memory://') return async () => {};

  await mkdir(dataDir, { recursive: true });
  const lockPath = join(dataDir, '.queuex-pglite.lock');
  const pidPath = join(dataDir, 'postmaster.pid');

  try {
    await writeFile(lockPath, String(process.pid), { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;

    const ownerPid = Number(await readFile(lockPath, 'utf8').catch(() => ''));
    if (ownerPid) {
      try {
        process.kill(ownerPid, 0);
        throw new Error(`PGlite is already open in process ${ownerPid}`);
      } catch (processError) {
        if (processError.message.startsWith('PGlite is already open')) throw processError;
        if (processError.code !== 'ESRCH') throw processError;
      }
    }

    await unlink(lockPath).catch(() => {});
    await writeFile(lockPath, String(process.pid), { flag: 'wx' });
  }

  // PGlite leaves this PostgreSQL sentinel after close; remove it only after
  // taking our exclusive process lock so the data directory can be reopened.
  await unlink(pidPath).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });

  return async () => {
    await unlink(pidPath).catch(() => {});
    await unlink(lockPath).catch(() => {});
  };
}

export async function createPgliteDb(
  dataDir = process.env.PGLITE_DATA_DIR || resolve(backendDirectory, '.pglite-runtime')
) {
  const { PGlite } = await import('@electric-sql/pglite');
  const releaseLock = await acquirePgliteLock(dataDir);
  let client;

  try {
    client = new PGlite(dataDir, { relaxedDurability: true });
    const files = (await readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const migrationTable = await client.query("SELECT to_regclass('public.schema_migrations') AS table_name");
    if (!migrationTable.rows[0]?.table_name) {
      const existingTables = await client.query("SELECT to_regclass('public.staff') AS table_name");
      if (existingTables.rows[0]?.table_name) {
        await client.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
        for (const baseline of files.filter(
          (file) => Number.parseInt(file.slice(0, 3), 10) <= 7 && !file.startsWith('004_')
        )) {
          await client.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [baseline]);
        }
      } else {
        await client.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
      }
    }

    for (const file of files) {
      const existing = await client.query('SELECT name FROM schema_migrations WHERE name = $1', [file]);
      if (existing.rows.length) continue;
      const sql = await readFile(join(migrationsDir, file), 'utf8');
      await client.exec(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }

    return {
      mode: 'pglite',
      async query(text, params = []) {
        const result = await client.query(text, params);
        return {
          rows: result.rows,
          rowCount: result.affectedRows ?? result.rows.length,
        };
      },
      async end() {
        await client.close();
        await releaseLock();
      },
    };
  } catch (error) {
    await client?.close().catch(() => {});
    await releaseLock();
    throw error;
  }
}

export async function createRuntimeDb(connectionString = env.databaseUrl) {
  if (process.env.USE_PGLITE === 'true') {
    return createPgliteDb();
  }

  let pool;
  try {
    pool = createPool(connectionString);
    await pool.query('SELECT 1');
    const migrationFiles = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
    await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    for (const file of migrationFiles) {
      const { rows } = await pool.query('SELECT name FROM schema_migrations WHERE name = $1', [file]);
      if (rows.length) continue;
      const sql = await readFile(join(migrationsDir, file), 'utf8');
      await pool.query('BEGIN');
      try {
        await pool.query(sql);
        await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await pool.query('COMMIT');
      } catch (error) {
        await pool.query('ROLLBACK');
        throw error;
      }
      console.log(`Applied migration: ${file}`);
    }
    return {
      mode: 'postgres',
      query: (text, params) => pool.query(text, params),
      end: () => pool.end(),
    };
  } catch (error) {
    await pool?.end().catch(() => {});
    if (process.env.NODE_ENV === 'production') throw error;
    console.warn(`PostgreSQL is unavailable (${error.message}); starting local PGlite database.`);
    return createPgliteDb();
  }
}
