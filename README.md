# QueueX (Tashkent) — Модуль «Auth, Calendar & Work Schedule / Ish jadvali»

Полнофункциональный full-stack модуль аутентификации (`client` / `admin`, JWT + `bcrypt`), интерактивного календаря с праздниками Узбекистана и управления графиком 12 специалистов для платформы **QueueX**.

## Стек технологий

- **Backend:** Node.js, Express, `pg` (PostgreSQL), `jsonwebtoken`, `bcrypt`
- **База данных:** PostgreSQL (SQL-миграции `001_work_schedule.sql`–`009_staff_scoped_booking_slots.sql`)
- **Frontend:** React + Vite (интерактивный календарь, онлайн-запись к двум чередующимся стоматологам и редактор смен)
- **Документация API:** `postman_collection.json`

## Базовый график 12 специалистов с разными сменами

| `weekday` | День | Специалисты по графику | Время |
|---|---|---|---|---|
| `0` | Понедельник | Несколько специалистов, смены `09:00–20:00` |
| `1` | Вторник | Несколько специалистов, смены `09:00–20:00` |
| `2` | Среда | Несколько специалистов, смены `09:00–20:00` |
| `3` | Четверг | Несколько специалистов, смены `09:00–20:00` |
| `4` | Пятница | Несколько специалистов, смены `09:00–20:00` |
| `5` | Суббота | Команда по сменам `10:00–17:00` |
| `6` | Воскресенье | **Общий выходной (Closed)** |

В таблице `holidays` при миграции предзаполняются праздники и дни отдыха Узбекистана на 2026 год (`2026-01-01`, `2026-03-08`, `2026-03-21`, `2026-05-09`, `2026-09-01`, `2026-10-01`, `2026-12-08`, `2026-12-31`).

## Ролевая модель (`client` и `admin`)

- **`client`** — регистрируется через форму регистрации (`POST /api/auth/register`), входит по `email` и `password` (`POST /api/auth/login`), просматривает календарь и графики, записывается на свободные 30-минутные интервалы и отменяет собственные записи.
- **`admin`** — входит по секретному паролю `ADMIN_SECRET_PASSWORD` (`POST /api/auth/admin-login`), управляет сменами, персональными отгулами и праздничными днями (`holidays`).

Два стоматолога работают по очереди: в каждый рабочий день календарь и форма записи показывают дежурного специалиста. Свободные слоты и уже созданные записи общие для всех клиентов; список обновляется автоматически каждые 15 секунд. Имена и email клиентов видны только администратору. Повторную бронь одного слота предотвращает уникальное ограничение базы данных.

## Настройка и запуск

### 1. Переменные окружения

Файл `.env` добавлен в `.gitignore` и не попадает в репозиторий. Скопируйте `.env.example` в `.env`:

```bash
cp .env.example .env
```

Переменные:
- `PORT=3001`
- `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/queuex_schedule`
- `CORS_ORIGIN=http://localhost:5173`
- `JWT_SECRET=change-this-to-a-strong-random-secret`
- `JWT_EXPIRES_IN=7d`
- `ADMIN_SECRET_PASSWORD=your_admin_secret_password`

### 2. Миграции, Backend и Frontend

```bash
cd backend
npm install
npm run migrate
npm test
npm run dev
```

```bash
cd frontend
npm install
npm run dev
```

При отсутствии запущенного внешнего PostgreSQL `backend` автоматически инициализирует встроенный `@electric-sql/pglite` и применяет SQL-миграции. Frontend доступен на `http://localhost:5173`.

### Деплой на Netlify

`netlify.toml` настраивает сборку фронтенда и Netlify Function для `/api/*`.
При использовании Netlify Database backend получает строку подключения через `@netlify/database`.
Для внешней PostgreSQL задайте `DATABASE_URL`. Также задайте переменные:

- `JWT_SECRET` — уникальный секрет для подписи токенов.
- `ADMIN_SECRET_PASSWORD` — пароль входа администратора.

При первом запуске API применит SQL-миграции к настроенной базе. Учётные записи, созданные только в локальной базе, в облачную базу автоматически не копируются.

## API Endpoints

### Аутентификация (`/api/auth`)
- `POST /api/auth/register` — регистрация клиента (`role` всегда `'client'`, `201` / `400` / `409`).
- `POST /api/auth/login` — вход клиента (`200` / `400` / `401`).
- `POST /api/auth/admin-login` — вход администратора по `adminPassword` (`200` / `400` / `401`).
- `GET /api/auth/me` `[verifyToken]` — профиль текущего пользователя (`200` / `401`).

### Календарь, праздники и расписание (`/api`)
- `GET /api/calendar?month=YYYY-MM` `[verifyToken]` — расписание всех 12 специалистов по дням месяца, `holidays` и `days_off`.
- `GET /api/bookings/availability?date=YYYY-MM-DD` `[verifyToken]` — дежурный стоматолог, часы смены и свободные 30-минутные интервалы.
- `GET /api/bookings?date=YYYY-MM-DD` `[verifyToken]` — занятые интервалы дня; данные клиентов доступны только администратору.
- `POST /api/bookings` `[verifyToken, requireClient]` — запись на свободное время (`date`, `start_time`; `409`, если слот уже занят).
- `DELETE /api/bookings/:id` `[verifyToken]` — отмена собственной записи клиентом или любой записи администратором.
- `GET /api/holidays` `[verifyToken]` — список праздников и дней отдыха.
- `POST /api/holidays` `[verifyToken, requireAdmin]` — добавление праздника/дня отдыха (`date`, `title`, `type: 'holiday' | 'rest'`).
- `DELETE /api/holidays/:id` `[verifyToken, requireAdmin]` — удаление праздника (`200` / `404`).
- `GET /api/staff` `[verifyToken]` — список специалистов из таблицы `staff`.
- `GET /api/staff/:staffId/schedule` `[verifyToken]` — смены и будущие `days_off` сотрудника.
- `POST /api/staff/:staffId/working-hours` `[verifyToken, requireAdmin]` — добавление смены (`400` на Воскресенье или неверное время, `409` на пересечение).
- `DELETE /api/working-hours/:id` `[verifyToken, requireAdmin]` — удаление смены (`200` / `404`).
- `POST /api/staff/:staffId/days-off` `[verifyToken, requireAdmin]` — добавление отгула (`201` / `400` / `409`).
- `DELETE /api/days-off/:id` `[verifyToken, requireAdmin]` — удаление отгула (`200` / `404`).
