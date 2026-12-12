-- QueueX (Tashkent): Work Schedule / Ish jadvali
-- Weekday convention: 0 = Monday (Понедельник) ... 6 = Sunday (Воскресенье)

CREATE TABLE IF NOT EXISTS working_hours (
  id SERIAL PRIMARY KEY,
  staff_id INTEGER NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday >= 0 AND weekday <= 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  CONSTRAINT chk_working_hours_time_order CHECK (start_time < end_time)
);

CREATE INDEX IF NOT EXISTS idx_working_hours_staff_weekday
  ON working_hours (staff_id, weekday, start_time);

CREATE TABLE IF NOT EXISTS days_off (
  id SERIAL PRIMARY KEY,
  staff_id INTEGER NOT NULL,
  date DATE NOT NULL,
  CONSTRAINT uq_days_off_staff_date UNIQUE (staff_id, date)
);

CREATE INDEX IF NOT EXISTS idx_days_off_staff_date
  ON days_off (staff_id, date);
