-- The two dental specialists take turns serving one day at a time.
DELETE FROM working_hours WHERE staff_id IN (5, 11);

INSERT INTO working_hours (staff_id, weekday, start_time, end_time)
SELECT staff.id, weekdays.weekday, '09:00'::time, '18:00'::time
FROM staff
CROSS JOIN (VALUES (0), (1), (2), (3), (4), (5)) AS weekdays(weekday)
WHERE staff.id IN (5, 11)
  AND staff.role = 'Dental Specialist';

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  appointment_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'booked'
    CHECK (status IN ('booked', 'cancelled')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at TIMESTAMP,
  CONSTRAINT chk_appointment_duration CHECK (
    start_time < end_time AND end_time = start_time + INTERVAL '30 minutes'
  )
);

CREATE INDEX IF NOT EXISTS idx_appointments_user_date
  ON appointments (user_id, appointment_date, start_time);

CREATE INDEX IF NOT EXISTS idx_appointments_date
  ON appointments (appointment_date);

CREATE UNIQUE INDEX IF NOT EXISTS uq_appointments_active_slot
  ON appointments (appointment_date, start_time)
  WHERE status = 'booked';
