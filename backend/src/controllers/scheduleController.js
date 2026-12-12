import { conflict, notFound } from '../utils/errors.js';
import {
  parsePositiveInt,
  validateDayOffInput,
  validateHolidayInput,
  validateMonthQuery,
  validateWorkingHoursInput,
} from '../validators/scheduleValidator.js';

function buildMonthCalendar({ year, monthNumber, month, staff, workingHours, holidays, daysOff }) {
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

  const days = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    const utcDay = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay();
    const weekday = (utcDay + 6) % 7;
    const isSunday = weekday === 6;
    const holiday = holidayByDate.get(dateStr) || null;
    const isClosed = isSunday || Boolean(holiday);
    const dayOffList = daysOffByDate.get(dateStr) || [];

    const rawShifts = isClosed ? [] : shiftsByWeekday.get(weekday) || [];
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
    });
  }

  return days;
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

        const [staffResult, workingHoursResult, holidaysResult, daysOffResult] =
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
          ]);

        const days = buildMonthCalendar({
          year,
          monthNumber,
          month,
          staff: staffResult.rows,
          workingHours: workingHoursResult.rows,
          holidays: holidaysResult.rows,
          daysOff: daysOffResult.rows,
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
