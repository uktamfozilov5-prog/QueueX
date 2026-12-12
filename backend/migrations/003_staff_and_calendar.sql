-- QueueX (Tashkent): 6 Specialists (Mon-Sat), Sunday Closed, and Holidays Calendar

CREATE TABLE IF NOT EXISTS staff (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(100) NOT NULL,
  branch VARCHAR(100) NOT NULL DEFAULT 'Ташкент · Центр',
  avatar VARCHAR(10) NOT NULL,
  assigned_weekday INTEGER NOT NULL CHECK (assigned_weekday >= 0 AND assigned_weekday <= 5),
  CONSTRAINT uq_staff_assigned_weekday UNIQUE (assigned_weekday)
);

INSERT INTO staff (id, name, role, branch, avatar, assigned_weekday)
VALUES
  (1, 'Jamshid Karimov', 'Barber & Stylist', 'Ташкент · Центр', 'JK', 0),
  (2, 'Malika Saidova', 'Brow Artist', 'Ташкент · Центр', 'MS', 1),
  (3, 'Timur Rakhmanov', 'Senior Barber', 'Ташкент · Чиланзар', 'TR', 2),
  (4, 'Zarina Yusupova', 'Nail Technician', 'Ташкент · Юнусабад', 'ZY', 3),
  (5, 'Rustam Aliev', 'Dental Specialist', 'Ташкент · Центр', 'RA', 4),
  (6, 'Dilnoza Khakimova', 'Cosmetologist', 'Ташкент · Мирабад', 'DK', 5)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  role = EXCLUDED.role,
  branch = EXCLUDED.branch,
  avatar = EXCLUDED.avatar,
  assigned_weekday = EXCLUDED.assigned_weekday;

SELECT setval(
  pg_get_serial_sequence('staff', 'id'),
  COALESCE((SELECT MAX(id) FROM staff), 1)
);

DELETE FROM working_hours WHERE weekday = 6;

INSERT INTO working_hours (staff_id, weekday, start_time, end_time)
SELECT v.staff_id, v.weekday, v.start_time, v.end_time
FROM (
  VALUES
    (1, 0, '09:00'::time, '18:00'::time),
    (2, 1, '09:00'::time, '18:00'::time),
    (3, 2, '09:00'::time, '18:00'::time),
    (4, 3, '09:00'::time, '18:00'::time),
    (5, 4, '09:00'::time, '18:00'::time),
    (6, 5, '10:00'::time, '17:00'::time)
) AS v(staff_id, weekday, start_time, end_time)
WHERE NOT EXISTS (
  SELECT 1
  FROM working_hours wh
  WHERE wh.staff_id = v.staff_id AND wh.weekday = v.weekday
);

CREATE TABLE IF NOT EXISTS holidays (
  id SERIAL PRIMARY KEY,
  date DATE UNIQUE NOT NULL,
  title VARCHAR(100) NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'holiday' CHECK (type IN ('holiday', 'rest'))
);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays (date);

INSERT INTO holidays (date, title, type)
VALUES
  ('2026-01-01', 'Новый год', 'holiday'),
  ('2026-03-08', 'Международный женский день', 'holiday'),
  ('2026-03-21', 'Навруз', 'holiday'),
  ('2026-05-09', 'День памяти и почестей', 'holiday'),
  ('2026-09-01', 'День независимости', 'holiday'),
  ('2026-10-01', 'День учителей и наставников', 'holiday'),
  ('2026-12-08', 'День Конституции', 'holiday'),
  ('2026-12-31', 'Предпраздничный выходной', 'rest')
ON CONFLICT (date) DO NOTHING;
