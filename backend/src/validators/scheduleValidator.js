import { badRequest } from '../utils/errors.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MAX_PG_INT = 2147483647;
const ALLOWED_HOLIDAY_TYPES = new Set(['holiday', 'rest']);

export function parsePositiveInt(value, fieldName = 'id') {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value <= 0 || value > MAX_PG_INT) {
      throw badRequest(`Параметр ${fieldName} должен быть положительным целым числом`);
    }
    return value;
  }

  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
    throw badRequest(`Параметр ${fieldName} должен быть положительным целым числом`);
  }

  const parsed = Number(value.trim());
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_PG_INT) {
    throw badRequest(`Параметр ${fieldName} должен быть положительным целым числом`);
  }

  return parsed;
}

function parseTimeToSeconds(value, fieldName) {
  if (typeof value !== 'string') {
    throw badRequest(`Поле ${fieldName} должно быть строкой в формате HH:MM`);
  }

  const trimmed = value.trim();
  const match = TIME_PATTERN.exec(trimmed);
  if (!match) {
    throw badRequest(
      `Некорректный формат ${fieldName}. Ожидается время в формате HH:MM (00:00–23:59)`
    );
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] ? Number(match[3]) : 0;

  return {
    normalized: match[3]
      ? `${match[1]}:${match[2]}:${match[3]}`
      : `${match[1]}:${match[2]}`,
    totalSeconds: hours * 3600 + minutes * 60 + seconds,
  };
}

function assertValidCalendarDate(dateString) {
  if (typeof dateString !== 'string' || !dateString.trim()) {
    throw badRequest('Поле date обязательно и должно быть в формате YYYY-MM-DD');
  }

  const trimmed = dateString.trim();
  const match = DATE_PATTERN.exec(trimmed);
  if (!match) {
    throw badRequest('Некорректный формат даты. Используйте YYYY-MM-DD');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    throw badRequest('Указана несуществующая календарная дата');
  }

  return trimmed;
}

export function validateWorkingHoursInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const { weekday, start_time, end_time } = body;

  if (weekday === undefined || weekday === null) {
    throw badRequest('Поле weekday обязательно (целое число от 0 до 6)');
  }

  if (typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw badRequest(
      'Поле weekday должно быть целым числом от 0 (Понедельник) до 6 (Воскресенье)'
    );
  }

  if (weekday === 6) {
    throw badRequest('Воскресенье — общий выходной день');
  }

  if (!start_time || !end_time) {
    throw badRequest('Поля start_time и end_time обязательны');
  }

  const parsedStart = parseTimeToSeconds(start_time, 'start_time');
  const parsedEnd = parseTimeToSeconds(end_time, 'end_time');

  if (parsedStart.totalSeconds >= parsedEnd.totalSeconds) {
    throw badRequest(
      'Время начала (start_time) должно быть строго меньше времени окончания (end_time)'
    );
  }

  return {
    weekday,
    start_time: parsedStart.normalized,
    end_time: parsedEnd.normalized,
  };
}

export function validateDayOffInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  return { date: assertValidCalendarDate(body.date) };
}

export function validateBookingInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const date = assertValidCalendarDate(body.date);
  const parsedStart = parseTimeToSeconds(body.start_time, 'start_time');
  const match = TIME_PATTERN.exec(parsedStart.normalized);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;

  if (minute % 30 !== 0 || second !== 0) {
    throw badRequest('Время записи должно начинаться с интервалом 30 минут');
  }

  return {
    date,
    start_time: `${match[1]}:${match[2]}`,
  };
}

export function validateMonthQuery(month) {
  if (month === undefined || month === null || month === '') {
    const now = new Date();
    const year = now.getFullYear();
    const mon = String(now.getMonth() + 1).padStart(2, '0');
    return { month: `${year}-${mon}`, year, monthNumber: now.getMonth() + 1 };
  }

  if (typeof month !== 'string') {
    throw badRequest('Параметр month должен быть в формате YYYY-MM');
  }

  const trimmed = month.trim();
  const match = MONTH_PATTERN.exec(trimmed);
  if (!match) {
    throw badRequest('Некорректный формат month. Используйте YYYY-MM (например, 2026-12)');
  }

  return {
    month: trimmed,
    year: Number(match[1]),
    monthNumber: Number(match[2]),
  };
}

export function validateHolidayInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Тело запроса должно быть JSON-объектом');
  }

  const date = assertValidCalendarDate(body.date);
  const title = typeof body.title === 'string' ? body.title.trim() : '';

  if (!title || title.length > 100) {
    throw badRequest('Укажите название праздника или дня отдыха (title, 1–100 символов)');
  }

  const type = body.type === undefined ? 'holiday' : body.type;
  if (typeof type !== 'string' || !ALLOWED_HOLIDAY_TYPES.has(type)) {
    throw badRequest('Тип должен быть holiday или rest');
  }

  return { date, title, type };
}
