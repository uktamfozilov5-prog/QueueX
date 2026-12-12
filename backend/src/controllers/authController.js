import bcrypt from 'bcrypt';
import { createHash, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { conflict, unauthorized } from '../utils/errors.js';
import {
  validateAdminLoginInput,
  validateLoginInput,
  validateRegisterInput,
} from '../validators/authValidator.js';

const SALT_ROUNDS = 10;

function signUserToken(payload) {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

function timingSafePasswordMatch(provided, expected) {
  if (!expected) return false;
  const providedDigest = createHash('sha256').update(provided).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function createAuthController(db) {
  return {
    async register(req, res, next) {
      try {
        const { full_name, email, password } = validateRegisterInput(req.body);

        const existingResult = await db.query(
          'SELECT id FROM users WHERE email = $1 LIMIT 1',
          [email]
        );
        if (existingResult.rows.length > 0) {
          throw conflict('Пользователь с таким email уже зарегистрирован');
        }

        const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

        const insertResult = await db.query(
          `INSERT INTO users (full_name, email, password_hash, role)
           VALUES ($1, $2, $3, 'client')
           RETURNING id, full_name, email, role, created_at`,
          [full_name, email, passwordHash]
        );

        const user = insertResult.rows[0];
        const token = signUserToken({
          id: user.id,
          email: user.email,
          role: 'client',
        });

        return res.status(201).json({ user, token });
      } catch (error) {
        if (error?.code === '23505') {
          return next(conflict('Пользователь с таким email уже зарегистрирован'));
        }
        return next(error);
      }
    },

    async login(req, res, next) {
      try {
        const { email, password } = validateLoginInput(req.body);

        const result = await db.query(
          `SELECT id, full_name, email, password_hash, role, created_at
           FROM users
           WHERE email = $1 AND role = 'client'
           LIMIT 1`,
          [email]
        );

        if (result.rows.length === 0) {
          throw unauthorized('Неверный email или пароль');
        }

        const record = result.rows[0];
        const isPasswordValid = await bcrypt.compare(password, record.password_hash);
        if (!isPasswordValid) {
          throw unauthorized('Неверный email или пароль');
        }

        const user = {
          id: record.id,
          full_name: record.full_name,
          email: record.email,
          role: 'client',
          created_at: record.created_at,
        };
        const token = signUserToken({
          id: user.id,
          email: user.email,
          role: 'client',
        });

        return res.status(200).json({ user, token });
      } catch (error) {
        return next(error);
      }
    },

    async adminLogin(req, res, next) {
      try {
        const { adminPassword, email } = validateAdminLoginInput(req.body);
        const secret = process.env.ADMIN_SECRET_PASSWORD || env.adminSecretPassword;

        if (!timingSafePasswordMatch(adminPassword, secret)) {
          throw unauthorized('Неверный пароль администратора');
        }

        const user = {
          id: 'admin',
          full_name: 'Администратор QueueX',
          email,
          role: 'admin',
        };
        const token = signUserToken({
          id: 'admin',
          email,
          role: 'admin',
        });

        return res.status(200).json({ user, token });
      } catch (error) {
        return next(error);
      }
    },

    async me(req, res, next) {
      try {
        if (req.user.role === 'admin' && req.user.id === 'admin') {
          return res.status(200).json({
            user: {
              id: 'admin',
              full_name: 'Администратор QueueX',
              email: req.user.email || 'admin@queuex.uz',
              role: 'admin',
            },
          });
        }

        const result = await db.query(
          `SELECT id, full_name, email, role, created_at
           FROM users
           WHERE id = $1
           LIMIT 1`,
          [req.user.id]
        );

        if (result.rows.length === 0) {
          throw unauthorized('Пользователь не найден или сессия устарела');
        }

        return res.status(200).json({ user: result.rows[0] });
      } catch (error) {
        return next(error);
      }
    },
  };
}
