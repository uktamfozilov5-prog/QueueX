import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export function verifyToken(req, _res, next) {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(unauthorized('Требуется авторизация: передайте Bearer-токен'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(unauthorized('Токен авторизации пуст'));
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
    };
    return next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(unauthorized('Срок действия токена истёк'));
    }
    return next(unauthorized('Недействительный токен авторизации'));
  }
}

export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(unauthorized('Пользователь не авторизован'));
  }

  if (req.user.role !== 'admin') {
    return next(
      forbidden('Доступ запрещён: редактирование расписания доступно только администратору')
    );
  }

  return next();
}

export function requireClient(req, _res, next) {
  if (!req.user) {
    return next(unauthorized('Пользователь не авторизован'));
  }

  if (req.user.role !== 'client') {
    return next(forbidden('Запись доступна только клиентам'));
  }

  return next();
}
