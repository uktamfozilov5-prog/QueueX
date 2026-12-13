import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envFiles = [
  resolve(process.cwd(), 'backend/.env'),
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../.env'),
  resolve(process.cwd(), '../../.env'),
];
const envFile = envFiles.find(existsSync);

if (envFile) dotenv.config({ path: envFile });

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
