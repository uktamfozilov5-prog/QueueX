import { conflict, notFound } from '../utils/errors.js';
import {
  parsePositiveInt,
  validateDayOffInput,
  validateBookingInput,
  validateHolidayInput,
  validateMonthQuery,
  validateWorkingHoursInput,
} from '../validators/scheduleValidator.js';

const DOCTOR_ROLE = 'Dental Specialist';
const ROTATION_ANCHOR = '2026-12-14';
const SLOT_MINUTES = 30;

function getWeekday(date) {
  const [year, month, day] = date.split('-').map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

function getRotationOrdinal(date) {
  const [year, month, day] = date.split('-').map(Number);
  const [anchorYear, anchorMonth, anchorDay] = ROTATION_ANCHOR.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const anchor = new Date(Date.UTC(anchorYear, anchorMonth - 1, anchorDay));
  const weekday = (utcDate.getUTCDay() + 6) % 7;
  const anchorWeekday = (anchor.getUTCDay() + 6) % 7;
  const weekStart = utcDate.getTime() - weekday * 86400000;
  const anchorWeekStart = anchor.getTime() - anchorWeekday * 86400000;
  const fullWeeks = Math.round((weekStart - anchorWeekStart) / (7 * 86400000));
  return fullWeeks * 6 + weekday;
}

function getOnDutyDoctor(date, doctors) {
  if (doctors.length < 2) {
    throw new Error('Для чередования в расписании нужны два специалиста со специальностью Dental Specialist');
  }
  const ordinal = getRotationOrdinal(date);
  const index = ((ordinal % doctors.length) + doctors.length) % doctors.length;
  return doctors[index];
}

function buildMonthCalendar({
  year,
  monthNumber,
  month,
  staff,
  workingHours,
  holidays,
  daysOff,
  bookingCounts,
}) {
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const staffMap = new Map(staff.map((member) => [member.id, member]));
  const holidayByDate = new Map(holidays.map((item) => [item.date, item]));

  const daysOffByDate = new Map();
  const dayOffStaffKeySet = new Set();
  for (const item of daysOff) {
    if (!daysOffByDate.has(item.date)) {
      daysOffByDate.set(item.date, []);
    }
    daysOffByDate.get(item.date).push(item);
    dayOffStaffKeySet.add(`${item.date}:${item.staff_id}`);
  }

  const shiftsByWeekday = new Map();
  for (const shift of workingHours) {
    if (!shiftsByWeekday.has(shift.weekday)) {
      shiftsByWeekday.set(shift.weekday, []);
    }
    shiftsByWeekday.get(shift.weekday).push(shift);
  }

  const doctors = staff
    .filter((member) => member.role === DOCTOR_ROLE)
    .sort((a, b) => a.id - b.id);
  const useDoctorRotation = doctors.length >= 2;
  const doctorIds = new Set(doctors.map((doctor) => doctor.id));

  const days = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    const utcDay = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay();
    const weekday = (utcDay + 6) % 7;
    const isSunday = weekday === 6;
    const holiday = holidayByDate.get(dateStr) || null;
    const isClosed = isSunday || Boolean(holiday);
    const dayOffList = daysOffByDate.get(dateStr) || [];

    let rawShifts = isClosed ? [] : shiftsByWeekday.get(weekday) || [];
    if (useDoctorRotation) {
      const onDutyDoctor = getOnDutyDoctor(dateStr, doctors);
      rawShifts = rawShifts.filter(
        (shift) => !doctorIds.has(shift.staff_id) || shift.staff_id === onDutyDoctor.id
      );
    }

    const shifts = rawShifts.map((shift) => {
      const specialist = staffMap.get(shift.staff_id);
      return {
        ...shift,
        staff_name: specialist ? specialist.name : `Специалист #${shift.staff_id}`,
        staff_role: specialist ? specialist.role : '',
        staff_avatar: specialist ? specialist.avatar : `#${shift.staff_id}`,
        staff_avatar_url: specialist ? specialist.avatar_url : null,
        staff_phone: specialist ? specialist.phone : null,
        is_day_off: dayOffStaffKeySet.has(`${dateStr}:${shift.staff_id}`),
      };
    });

    days.push({
      date: dateStr,
      day,
      weekday,
      is_sunday: isSunday,
      holiday,
      is_closed: isClosed,
      shifts,
      days_off: dayOffList,
      booked_count: bookingCounts.get(dateStr) || 0,
    });
  }

  return days;
}

function getTashkentNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  };
}

function isBookingInPast(date, startTime) {
  const now = getTashkentNow();
  if (date !== now.date) return date < now.date;
  const [hours, minutes] = startTime.split(':').map(Number);
  return hours * 60 + minutes <= now.minutes;
}

function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function formatTime(minutes) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function createSlots(startTime, endTime, occupiedSlots, date) {
  const slots = [];
  const shiftEnd = timeToMinutes(endTime);
  for (let start = timeToMinutes(startTime); start + SLOT_MINUTES <= shiftEnd; start += SLOT_MINUTES) {
    const time = formatTime(start);
    slots.push({
      start_time: time,
      end_time: formatTime(start + SLOT_MINUTES),
      available: !occupiedSlots.has(time) && !isBookingInPast(date, time),
    });
  }
  return slots;
}

async function getBookingAvailability(db, date) {
  const weekday = getWeekday(date);
  if (weekday === 6) {
    return {
      date,
      is_closed: true,
      closed_reason: 'Воскресенье — выходной день',
      staff: null,
      shift: null,
      slots: [],
    };
  }

  const doctorsResult = await db.query(
    `SELECT id, name, role, branch, avatar, avatar_url, phone
     FROM staff
     WHERE role = $1
     ORDER BY id ASC
     LIMIT 2`,
    [DOCTOR_ROLE]
  );
  const doctor = getOnDutyDoctor(date, doctorsResult.rows);
  const [shiftResult, holidayResult, daysOffResult, bookingsResult] = await Promise.all([
    db.query(
      `SELECT TO_CHAR(start_time, 'HH24:MI') AS start_time,
              TO_CHAR(end_time, 'HH24:MI') AS end_time
       FROM working_hours
       WHERE staff_id = $1 AND weekday = $2
       ORDER BY start_time ASC
       LIMIT 1`,
      [doctor.id, weekday]
    ),
    db.query('SELECT title, type FROM holidays WHERE date = $1::date LIMIT 1', [date]),
    db.query('SELECT id FROM days_off WHERE staff_id = $1 AND date = $2::date LIMIT 1', [
      doctor.id,
      date,
    ]),
    db.query(
      `SELECT TO_CHAR(start_time, 'HH24:MI') AS start_time
       FROM appointments
       WHERE staff_id = $1
         AND appointment_date = $2::date
         AND status = 'booked'`,
      [doctor.id, date]
    ),
  ]);

  const shift = shiftResult.rows[0] || null;
  const holiday = holidayResult.rows[0] || null;
  const isDayOff = daysOffResult.rows.length > 0;
  const occupiedSlots = new Set(bookingsResult.rows.map((booking) => booking.start_time));
  const closedReason = holiday
    ? `${holiday.type === 'holiday' ? 'Праздничный день' : 'Выходной'}: ${holiday.title}`
    : isDayOff
      ? 'Специалист не работает в этот день'
      : !shift
        ? 'Для специалиста не назначена смена'
        : null;

  return {
    date,
    is_closed: Boolean(closedReason),
    closed_reason: closedReason,
    staff: doctor,
    shift,
    slots:
      !closedReason && shift
        ? createSlots(shift.start_time, shift.end_time, occupiedSlots, date)
        : [],
  };
}

export function createScheduleController(db) {
  return {
    async listStaff(_req, res, next) {
      try {
        const result = await db.query(
          `SELECT id, name, role, branch, avatar, assigned_weekday
           FROM staff
           ORDER BY assigned_weekday ASC, id ASC`
        );
        return res.status(200).json({ staff: result.rows });
      } catch (error) {
        return next(error);
      }
    },

    async getCalendar(req, res, next) {
      try {
        const { month, year, monthNumber } = validateMonthQuery(req.query.month);
        const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
        const monthStart = `${month}-01`;
        const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`;

        const [
          staffResult,
          workingHoursResult,
          holidaysResult,
          daysOffResult,
          bookingCountsResult,
        ] =
          await Promise.all([
            db.query(
              `SELECT id, name, role, branch, avatar, assigned_weekday
               FROM staff
               ORDER BY assigned_weekday ASC, id ASC`
            ),
            db.query(
              `SELECT id,
                      staff_id,
                      weekday,
                      TO_CHAR(start_time, 'HH24:MI') AS start_time,
                      TO_CHAR(end_time, 'HH24:MI') AS end_time
               FROM working_hours
               ORDER BY weekday ASC, start_time ASC`
            ),
            db.query(
              `SELECT id,
                      TO_CHAR(date, 'YYYY-MM-DD') AS date,
                      title,
                      type
               FROM holidays
               WHERE date >= $1::date AND date <= $2::date
               ORDER BY date ASC`,
              [monthStart, monthEnd]
            ),
            db.query(
              `SELECT d.id,
                      d.staff_id,
                      s.name AS staff_name,
                      TO_CHAR(d.date, 'YYYY-MM-DD') AS date
               FROM days_off d
               LEFT JOIN staff s ON s.id = d.staff_id
               WHERE d.date >= $1::date AND d.date <= $2::date
               ORDER BY d.date ASC, d.staff_id ASC`,
              [monthStart, monthEnd]
            ),
            db.query(
              `SELECT TO_CHAR(appointment_date, 'YYYY-MM-DD') AS date,
                      COUNT(*)::INTEGER AS booked_count
               FROM appointments
               WHERE appointment_date >= $1::date
                 AND appointment_date <= $2::date
                 AND status = 'booked'
               GROUP BY appointment_date`,
              [monthStart, monthEnd]
            ),
          ]);

        const bookingCounts = new Map(
          bookingCountsResult.rows.map((item) => [item.date, Number(item.booked_count)])
        );
        const days = buildMonthCalendar({
          year,
          monthNumber,
          month,
          staff: staffResult.rows,
          workingHours: workingHoursResult.rows,
          holidays: holidaysResult.rows,
          daysOff: daysOffResult.rows,
          bookingCounts,
        });

        return res.status(200).json({
          month,
          staff: staffResult.rows,
          working_hours: workingHoursResult.rows,
          holidays: holidaysResult.rows,
          days_off: daysOffResult.rows,
          days,
        });
      } catch (error) {
        return next(error);
      }
    },

    async getBookingAvailability(req, res, next) {
      try {
        const { date } = validateDayOffInput({ date: req.query.date });
        const availability = await getBookingAvailability(db, date);
        return res.status(200).json(availability);
      } catch (error) {
        return next(error);
      }
    },

    async listBookings(req, res, next) {
      try {
        const { date } = validateDayOffInput({ date: req.query.date });
        const isAdmin = req.user.role === 'admin';
        const result = await db.query(
          `SELECT a.id,
                  a.user_id,
                  a.staff_id,
                  TO_CHAR(a.appointment_date, 'YYYY-MM-DD') AS date,
                  TO_CHAR(a.start_time, 'HH24:MI') AS start_time,
                  TO_CHAR(a.end_time, 'HH24:MI') AS end_time,
                  a.status,
                  s.name AS staff_name,
                  CASE WHEN $2::boolean THEN u.full_name END AS client_name,
                  CASE WHEN $2::boolean THEN u.email END AS client_email,
                  (a.user_id = $3) AS is_mine
           FROM appointments a
           JOIN staff s ON s.id = a.staff_id
           JOIN users u ON u.id = a.user_id
           WHERE a.appointment_date = $1::date
             AND a.status = 'booked'
           ORDER BY a.start_time ASC`,
          [date, isAdmin, isAdmin ? 0 : req.user.id]
        );
        return res.status(200).json({
          appointments: result.rows.map((appointment) => {
            if (isAdmin) return appointment;
            const { client_name, client_email, ...publicAppointment } = appointment;
            return publicAppointment;
          }),
        });
      } catch (error) {
        return next(error);
      }
    },

    async createBooking(req, res, next) {
      try {
        const { date, start_time } = validateBookingInput(req.body);
        if (isBookingInPast(date, start_time)) {
          throw conflict('Нельзя записаться на прошедшее время');
        }

        const availability = await getBookingAvailability(db, date);
        const slot = availability.slots.find((item) => item.start_time === start_time);
        if (!slot?.available) {
          throw conflict(
            availability.closed_reason ||
              'Это время уже занято или недоступно для записи'
          );
        }

        const result = await db.query(
          `INSERT INTO appointments (
             user_id, staff_id, appointment_date, start_time, end_time
           )
           VALUES ($1, $2, $3::date, $4::time, $5::time)
           RETURNING id,
                     user_id,
                     staff_id,
                     TO_CHAR(appointment_date, 'YYYY-MM-DD') AS date,
                     TO_CHAR(start_time, 'HH24:MI') AS start_time,
                     TO_CHAR(end_time, 'HH24:MI') AS end_time,
                     status`,
          [req.user.id, availability.staff.id, date, slot.start_time, slot.end_time]
        );

        return res.status(201).json({
          appointment: {
            ...result.rows[0],
            staff_name: availability.staff.name,
          },
        });
      } catch (error) {
        if (error?.code === '23505') {
          return next(conflict('Это время уже забронировал другой клиент'));
        }
        return next(error);
      }
    },

    async cancelBooking(req, res, next) {
      try {
        const id = parsePositiveInt(req.params.id, 'id');
        const isAdmin = req.user.role === 'admin';
        const result = await db.query(
          isAdmin
            ? `UPDATE appointments
               SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP
               WHERE id = $1 AND status = 'booked'
               RETURNING id`
            : `UPDATE appointments
               SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP
               WHERE id = $1 AND user_id = $2 AND status = 'booked'
               RETURNING id`,
          isAdmin ? [id] : [id, req.user.id]
        );
        if (result.rows.length === 0) {
          throw notFound('Активная запись не найдена');
        }
        return res.status(200).json({
          message: 'Запись отменена',
          appointment_id: result.rows[0].id,
        });
      } catch (error) {
        return next(error);
      }
    },

    async listHolidays(_req, res, next) {
      try {
        const result = await db.query(
          `SELECT id,
                  TO_CHAR(date, 'YYYY-MM-DD') AS date,
                  title,
                  type
           FROM holidays
           ORDER BY date ASC`
        );
        return res.status(200).json({ holidays: result.rows });
      } catch (error) {
        return next(error);
      }
    },

    async addHoliday(req, res, next) {
      try {
        const { date, title, type } = validateHolidayInput(req.body);

        const existingResult = await db.query(
          `SELECT id FROM holidays WHERE date = $1::date LIMIT 1`,
          [date]
        );
        if (existingResult.rows.length > 0) {
          throw conflict(`На дату ${date} уже добавлен праздничный или нерабочий день`);
        }

        const insertResult = await db.query(
          `INSERT INTO holidays (date, title, type)
           VALUES ($1::date, $2, $3)
           RETURNING id,
                     TO_CHAR(date, 'YYYY-MM-DD') AS date,
                     title,
                     type`,
          [date, title, type]
        );

        return res.status(201).json(insertResult.rows[0]);
      } catch (error) {
        if (error?.code === '23505') {
          return next(conflict('На указанную дату уже добавлен праздничный или нерабочий день'));
        }
        return next(error);
      }
    },

    async deleteHoliday(req, res, next) {
      try {
        const id = parsePositiveInt(req.params.id, 'id');

        const result = await db.query(
          `DELETE FROM holidays
           WHERE id = $1
           RETURNING id,
                     TO_CHAR(date, 'YYYY-MM-DD') AS date,
                     title,
                     type`,
          [id]
        );

        if (result.rows.length === 0) {
          throw notFound('Праздничный день не найден');
        }

        return res.status(200).json({
          message: 'Праздничный день удалён',
          holiday: result.rows[0],
        });
      } catch (error) {
        return next(error);
      }
    },

    async addWorkingHours(req, res, next) {
      try {
        const staffId = parsePositiveInt(req.params.staffId, 'staffId');
        const { weekday, start_time, end_time } = validateWorkingHoursInput(req.body);

        const overlapResult = await db.query(
          `SELECT id,
                  TO_CHAR(start_time, 'HH24:MI') AS start_time,
                  TO_CHAR(end_time, 'HH24:MI') AS end_time
           FROM working_hours
           WHERE staff_id = $1
             AND weekday = $2
             AND $3::time < end_time
             AND $4::time > start_time
           LIMIT 1`,
          [staffId, weekday, start_time, end_time]
        );

        if (overlapResult.rows.length > 0) {
          const existing = overlapResult.rows[0];
          throw conflict(
            `Рабочий интервал пересекается с существующей сменой (${existing.start_time}–${existing.end_time})`,
            { existing }
          );
        }

        const insertResult = await db.query(
          `INSERT INTO working_hours (staff_id, weekday, start_time, end_time)
           VALUES ($1, $2, $3::time, $4::time)
           RETURNING id,
                     staff_id,
                     weekday,
                     TO_CHAR(start_time, 'HH24:MI') AS start_time,
                     TO_CHAR(end_time, 'HH24:MI') AS end_time`,
          [staffId, weekday, start_time, end_time]
        );

        return res.status(201).json(insertResult.rows[0]);
      } catch (error) {
        return next(error);
      }
    },

    async getSchedule(req, res, next) {
      try {
        const staffId = parsePositiveInt(req.params.staffId, 'staffId');

        const [workingHoursResult, daysOffResult] = await Promise.all([
          db.query(
            `SELECT id,
                    staff_id,
                    weekday,
                    TO_CHAR(start_time, 'HH24:MI') AS start_time,
                    TO_CHAR(end_time, 'HH24:MI') AS end_time
             FROM working_hours
             WHERE staff_id = $1
             ORDER BY weekday ASC, start_time ASC`,
            [staffId]
          ),
          db.query(
            `SELECT id,
                    staff_id,
                    TO_CHAR(date, 'YYYY-MM-DD') AS date
             FROM days_off
             WHERE staff_id = $1
               AND date >= CURRENT_DATE
             ORDER BY date ASC`,
            [staffId]
          ),
        ]);

        return res.status(200).json({
          staff_id: staffId,
          working_hours: workingHoursResult.rows,
          days_off: daysOffResult.rows,
        });
      } catch (error) {
        return next(error);
      }
    },

    async deleteWorkingHours(req, res, next) {
      try {
        const id = parsePositiveInt(req.params.id, 'id');

        const result = await db.query(
          `DELETE FROM working_hours
           WHERE id = $1
           RETURNING id,
                     staff_id,
                     weekday,
                     TO_CHAR(start_time, 'HH24:MI') AS start_time,
                     TO_CHAR(end_time, 'HH24:MI') AS end_time`,
          [id]
        );

        if (result.rows.length === 0) {
          throw notFound('Рабочий интервал не найден');
        }

        return res.status(200).json({
          message: 'Рабочий интервал удалён',
          working_hour: result.rows[0],
        });
      } catch (error) {
        return next(error);
      }
    },

    async addDayOff(req, res, next) {
      try {
        const staffId = parsePositiveInt(req.params.staffId, 'staffId');
        const { date } = validateDayOffInput(req.body);

        const existingResult = await db.query(
          `SELECT id
           FROM days_off
           WHERE staff_id = $1 AND date = $2::date
           LIMIT 1`,
          [staffId, date]
        );

        if (existingResult.rows.length > 0) {
          throw conflict(
            `Выходной день ${date} уже назначен для сотрудника #${staffId}`
          );
        }

        const insertResult = await db.query(
          `INSERT INTO days_off (staff_id, date)
           VALUES ($1, $2::date)
           RETURNING id,
                     staff_id,
                     TO_CHAR(date, 'YYYY-MM-DD') AS date`,
          [staffId, date]
        );

        return res.status(201).json(insertResult.rows[0]);
      } catch (error) {
        if (error?.code === '23505') {
          return next(
            conflict('Выходной день на указанную дату уже существует для данного сотрудника')
          );
        }
        return next(error);
      }
    },

    async deleteDayOff(req, res, next) {
      try {
        const id = parsePositiveInt(req.params.id, 'id');

        const result = await db.query(
          `DELETE FROM days_off
           WHERE id = $1
           RETURNING id,
                     staff_id,
                     TO_CHAR(date, 'YYYY-MM-DD') AS date`,
          [id]
        );

        if (result.rows.length === 0) {
          throw notFound('Выходной день не найден');
        }

        return res.status(200).json({
          message: 'Выходной день удалён',
          day_off: result.rows[0],
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}
