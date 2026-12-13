import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const backendEnv = resolve(__dirname, '../../.env');
const rootEnv = resolve(__dirname, '../../../.env');
const workspaceEnv = resolve(__dirname, '../../../.env');

if (existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv });
} else if (existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else {
  if (existsSync(workspaceEnv)) dotenv.config({ path: workspaceEnv });
}

export const env = {
  port: Number(process.env.PORT) || 3001,
  databaseUrl:
    process.env.NETLIFY_DB_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/queuex_schedule',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret: process.env.JWT_SECRET || 'queuex-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminSecretPassword: process.env.ADMIN_SECRET_PASSWORD || '',
};
