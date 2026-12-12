export class AppError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const badRequest = (message, details) =>
  new AppError(400, message, details);
export const unauthorized = (message = 'Требуется авторизация') =>
  new AppError(401, message);
export const forbidden = (message = 'Недостаточно прав доступа') =>
  new AppError(403, message);
export const notFound = (message = 'Ресурс не найден') =>
  new AppError(404, message);
export const conflict = (message, details) => new AppError(409, message, details);
