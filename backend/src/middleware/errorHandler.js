import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, res) {
  return res.status(404).json({
    error: `Маршрут ${req.method} ${req.originalUrl} не найден`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: 'Некорректный JSON в теле запроса',
    });
  }

  if (err instanceof AppError) {
    const payload = { error: err.message };
    if (err.details !== undefined) {
      payload.details = err.details;
    }
    return res.status(err.statusCode).json(payload);
  }

  if (err?.code === '23505') {
    return res.status(409).json({
      error: 'Конфликт уникальности данных',
    });
  }

  if (err?.code === '23514') {
    return res.status(400).json({
      error: 'Данные не прошли ограничения базы данных',
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({
    error: 'Внутренняя ошибка сервера',
  });
}
