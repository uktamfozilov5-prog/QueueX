DROP INDEX IF EXISTS uq_appointments_active_slot;

CREATE UNIQUE INDEX uq_appointments_active_slot
  ON appointments (staff_id, appointment_date, start_time)
  WHERE status = 'booked';
