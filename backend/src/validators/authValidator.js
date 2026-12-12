import { badRequest } from '../utils/errors.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegisterInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  if (!fullName || fullName.length > 100) {
    throw badRequest('Укажите корректное имя (full_name, от 1 до 100 символов)');
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 150 || !EMAIL_PATTERN.test(email)) {
    throw badRequest('Укажите корректный адрес электронной почты');
  }

  if (typeof body.password !== 'string' || body.password.length < 6 || body.password.length > 128) {
    throw badRequest('Пароль должен содержать не менее 6 символов');
  }

  return {
    full_name: fullName,
    email,
    password: body.password,
  };
}

export function validateLoginInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || !EMAIL_PATTERN.test(email)) {
    throw badRequest('Укажите корректный email');
  }

  if (typeof body.password !== 'string' || body.password.length === 0) {
    throw badRequest('Введите пароль');
  }

  return {
    email,
    password: body.password,
  };
}

export function validateAdminLoginInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const adminPassword = body.adminPassword;
  if (typeof adminPassword !== 'string' || adminPassword.length === 0) {
    throw badRequest('Введите секретный пароль администратора (adminPassword)');
  }

  const email =
    typeof body.email === 'string' && body.email.trim()
      ? body.email.trim().toLowerCase()
      : 'admin@queuex.uz';

  return {
    adminPassword,
    email,
  };
}
