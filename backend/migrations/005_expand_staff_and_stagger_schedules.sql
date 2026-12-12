-- Expand the team and assign staggered weekly schedules.
ALTER TABLE staff DROP CONSTRAINT IF EXISTS uq_staff_assigned_weekday;

INSERT INTO staff (id, name, role, branch, avatar, assigned_weekday)
VALUES
  (7, 'Azizbek Tursunov', 'Barber', 'Ташкент · Чиланзар', 'AT', 0),
  (8, 'Madina Karimova', 'Brow Artist', 'Ташкент · Центр', 'MK', 1),
  (9, 'Sardor Rakhimov', 'Stylist', 'Ташкент · Юнусабад', 'SR', 2),
  (10, 'Aziza Tursunova', 'Nail Technician', 'Ташкент · Мирабад', 'AT', 3),
  (11, 'Bekzod Umarov', 'Dental Specialist', 'Ташкент · Центр', 'BU', 4),
  (12, 'Nodira Islomova', 'Cosmetologist', 'Ташкент · Чиланзар', 'NI', 5)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  role = EXCLUDED.role,
  branch = EXCLUDED.branch,
  avatar = EXCLUDED.avatar,
  assigned_weekday = EXCLUDED.assigned_weekday;

SELECT setval(pg_get_serial_sequence('staff', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM staff), 1), 12));

UPDATE staff SET
  phone = CASE id
    WHEN 7 THEN '+998 90 701-01-07'
    WHEN 8 THEN '+998 90 801-01-08'
    WHEN 9 THEN '+998 91 901-01-09'
    WHEN 10 THEN '+998 93 101-01-10'
    WHEN 11 THEN '+998 94 201-01-11'
    WHEN 12 THEN '+998 97 301-01-12'
  END,
  avatar_url = '/avatars/staff-' || id || '.svg'
WHERE id BETWEEN 7 AND 12;

-- Replace the one-person-per-day seed with overlapping, varied weekly shifts.
DELETE FROM working_hours WHERE staff_id BETWEEN 1 AND 12;
INSERT INTO working_hours (staff_id, weekday, start_time, end_time)
VALUES
  (1,0,'09:00','18:00'), (1,1,'09:00','18:00'), (1,2,'10:00','19:00'), (1,3,'09:00','18:00'), (1,4,'09:00','18:00'),
  (2,0,'10:00','19:00'), (2,1,'10:00','19:00'), (2,3,'10:00','19:00'), (2,4,'10:00','19:00'), (2,5,'10:00','17:00'),
  (3,0,'09:00','18:00'), (3,1,'09:00','18:00'), (3,2,'09:00','18:00'), (3,4,'09:00','18:00'), (3,5,'10:00','17:00'),
  (4,0,'11:00','20:00'), (4,1,'11:00','20:00'), (4,2,'11:00','20:00'), (4,3,'11:00','20:00'), (4,5,'10:00','17:00'),
  (5,0,'09:00','18:00'), (5,2,'09:00','18:00'), (5,3,'09:00','18:00'), (5,4,'09:00','18:00'), (5,5,'10:00','17:00'),
  (6,1,'10:00','19:00'), (6,2,'10:00','19:00'), (6,3,'10:00','19:00'), (6,4,'10:00','19:00'), (6,5,'10:00','17:00'),
  (7,0,'12:00','20:00'), (7,1,'12:00','20:00'), (7,2,'12:00','20:00'), (7,3,'12:00','20:00'), (7,4,'12:00','20:00'),
  (8,0,'09:00','17:00'), (8,1,'09:00','17:00'), (8,2,'09:00','17:00'), (8,4,'09:00','17:00'), (8,5,'10:00','17:00'),
  (9,1,'11:00','20:00'), (9,2,'11:00','20:00'), (9,3,'11:00','20:00'), (9,4,'11:00','20:00'), (9,5,'10:00','17:00'),
  (10,0,'10:00','19:00'), (10,1,'10:00','19:00'), (10,3,'10:00','19:00'), (10,4,'10:00','19:00'), (10,5,'10:00','17:00'),
  (11,0,'09:00','18:00'), (11,1,'09:00','18:00'), (11,2,'09:00','18:00'), (11,3,'09:00','18:00'), (11,5,'10:00','17:00'),
  (12,0,'12:00','20:00'), (12,2,'12:00','20:00'), (12,3,'12:00','20:00'), (12,4,'12:00','20:00'), (12,5,'10:00','17:00');
