import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createPgliteDb } from '../src/db/pool.js';

function createInMemoryDb() {
  let nextWorkingHourId = 1;
  let nextDayOffId = 1;
  let nextUserId = 1;
  let nextHolidayId = 2;
  const staff = [
    { id: 1, name: 'Jamshid Karimov', role: 'Barber & Stylist', branch: 'Ташкент · Центр', avatar: 'JK', assigned_weekday: 0 },
    { id: 2, name: 'Malika Saidova', role: 'Brow Artist', branch: 'Ташкент · Центр', avatar: 'MS', assigned_weekday: 1 },
    { id: 3, name: 'Timur Rakhmanov', role: 'Senior Barber', branch: 'Ташкент · Чиланзар', avatar: 'TR', assigned_weekday: 2 },
    { id: 4, name: 'Zarina Yusupova', role: 'Nail Technician', branch: 'Ташкент · Юнусабад', avatar: 'ZY', assigned_weekday: 3 },
    { id: 5, name: 'Rustam Aliev', role: 'Dental Specialist', branch: 'Ташкент · Центр', avatar: 'RA', assigned_weekday: 4 },
    { id: 6, name: 'Dilnoza Khakimova', role: 'Cosmetologist', branch: 'Ташкент · Мирабад', avatar: 'DK', assigned_weekday: 5 },
  ];
  const workingHours = [];
  const daysOff = [];
  const users = [];
  const holidays = [
    { id: 1, date: '2026-12-08', title: 'День Конституции', type: 'holiday' },
  ];

  const toHHMM = (timeStr) => timeStr.slice(0, 5);
  const toSeconds = (timeStr) => {
    const parts = timeStr.split(':').map(Number);
    return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
  };
  const todayIso = () => new Date().toISOString().slice(0, 10);

  return {
    workingHours,
    daysOff,
    users,
    holidays,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();

      if (normalized.startsWith('SELECT id, name, role, branch, avatar, assigned_weekday FROM staff')) {
        return { rows: staff.map((s) => ({ ...s })), rowCount: staff.length };
      }

      if (normalized.startsWith('SELECT TO_CHAR(appointment_date,') && normalized.includes('GROUP BY appointment_date')) {
        return { rows: [], rowCount: 0 };
      }

      if (normalized.startsWith('SELECT id FROM users WHERE email = $1')) {
        const [email] = params;
        const rows = users.filter((u) => u.email === email).slice(0, 1).map((u) => ({ id: u.id }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('INSERT INTO users')) {
        const [full_name, email, password_hash] = params;
        if (users.some((u) => u.email === email)) {
          const err = new Error('duplicate email');
          err.code = '23505';
          throw err;
        }
        const record = {
          id: nextUserId++,
          full_name,
          email,
          password_hash,
          role: 'client',
          created_at: new Date().toISOString(),
        };
        users.push(record);
        const { password_hash: _, ...safeUser } = record;
        return { rows: [safeUser], rowCount: 1 };
      }

      if (normalized.includes("FROM users WHERE email = $1 AND role = 'client'")) {
        const [email] = params;
        const rows = users
          .filter((u) => u.email === email && u.role === 'client')
          .slice(0, 1)
          .map((u) => ({ ...u }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('SELECT id, full_name, email, role, created_at FROM users WHERE id = $1')) {
        const [id] = params;
        const rows = users
          .filter((u) => u.id === id)
          .slice(0, 1)
          .map(({ password_hash: _, ...safeUser }) => safeUser);
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('SELECT id, TO_CHAR(start_time')) {
        const [staffId, weekday, newStart, newEnd] = params;
        const rows = workingHours
          .filter(
            (row) =>
              row.staff_id === staffId &&
              row.weekday === weekday &&
              toSeconds(newStart) < toSeconds(row.end_time) &&
              toSeconds(newEnd) > toSeconds(row.start_time)
          )
          .slice(0, 1)
          .map((row) => ({
            id: row.id,
            start_time: toHHMM(row.start_time),
            end_time: toHHMM(row.end_time),
          }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('INSERT INTO working_hours')) {
        const [staffId, weekday, startTime, endTime] = params;
        const record = {
          id: nextWorkingHourId++,
          staff_id: staffId,
          weekday,
          start_time: toHHMM(startTime),
          end_time: toHHMM(endTime),
        };
        workingHours.push(record);
        return { rows: [{ ...record }], rowCount: 1 };
      }

      if (normalized.includes('FROM working_hours WHERE staff_id = $1')) {
        const [staffId] = params;
        const rows = workingHours
          .filter((row) => row.staff_id === staffId)
          .sort((a, b) =>
            a.weekday !== b.weekday
              ? a.weekday - b.weekday
              : toSeconds(a.start_time) - toSeconds(b.start_time)
          )
          .map((row) => ({ ...row }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('FROM working_hours ORDER BY weekday ASC')) {
        const rows = [...workingHours]
          .sort((a, b) =>
            a.weekday !== b.weekday
              ? a.weekday - b.weekday
              : toSeconds(a.start_time) - toSeconds(b.start_time)
          )
          .map((row) => ({ ...row }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('FROM days_off WHERE staff_id = $1 AND date >= CURRENT_DATE')) {
        const [staffId] = params;
        const today = todayIso();
        const rows = daysOff
          .filter((row) => row.staff_id === staffId && row.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((row) => ({ ...row }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('FROM days_off d LEFT JOIN staff s')) {
        const [start, end] = params;
        const rows = daysOff
          .filter((row) => row.date >= start && row.date <= end)
          .map((row) => ({
            ...row,
            staff_name: staff.find((s) => s.id === row.staff_id)?.name || null,
          }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('DELETE FROM working_hours WHERE id = $1')) {
        const [id] = params;
        const idx = workingHours.findIndex((row) => row.id === id);
        if (idx === -1) return { rows: [], rowCount: 0 };
        const [deleted] = workingHours.splice(idx, 1);
        return { rows: [{ ...deleted }], rowCount: 1 };
      }

      if (normalized.startsWith('SELECT id FROM days_off WHERE staff_id = $1 AND date = $2::date')) {
        const [staffId, date] = params;
        const rows = daysOff
          .filter((row) => row.staff_id === staffId && row.date === date)
          .slice(0, 1)
          .map((row) => ({ id: row.id }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('INSERT INTO days_off')) {
        const [staffId, date] = params;
        if (daysOff.some((row) => row.staff_id === staffId && row.date === date)) {
          const err = new Error('duplicate key value violates unique constraint');
          err.code = '23505';
          throw err;
        }
        const record = { id: nextDayOffId++, staff_id: staffId, date };
        daysOff.push(record);
        return { rows: [{ ...record }], rowCount: 1 };
      }

      if (normalized.startsWith('DELETE FROM days_off WHERE id = $1')) {
        const [id] = params;
        const idx = daysOff.findIndex((row) => row.id === id);
        if (idx === -1) return { rows: [], rowCount: 0 };
        const [deleted] = daysOff.splice(idx, 1);
        return { rows: [{ ...deleted }], rowCount: 1 };
      }

      if (normalized.includes('FROM holidays WHERE date >= $1::date')) {
        const [start, end] = params;
        const rows = holidays
          .filter((h) => h.date >= start && h.date <= end)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((h) => ({ ...h }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.includes('FROM holidays ORDER BY date ASC')) {
        const rows = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('SELECT id FROM holidays WHERE date = $1::date')) {
        const [date] = params;
        const rows = holidays.filter((h) => h.date === date).slice(0, 1).map((h) => ({ id: h.id }));
        return { rows, rowCount: rows.length };
      }

      if (normalized.startsWith('INSERT INTO holidays')) {
        const [date, title, type] = params;
        const record = { id: nextHolidayId++, date, title, type };
        holidays.push(record);
        return { rows: [{ ...record }], rowCount: 1 };
      }

      if (normalized.startsWith('DELETE FROM holidays WHERE id = $1')) {
        const [id] = params;
        const idx = holidays.findIndex((h) => h.id === id);
        if (idx === -1) return { rows: [], rowCount: 0 };
        const [deleted] = holidays.splice(idx, 1);
        return { rows: [{ ...deleted }], rowCount: 1 };
      }

      throw new Error(`Unexpected query: ${normalized}`);
    },
  };
}

function makeToken(payload = { id: 'admin', email: 'admin@queuex.uz', role: 'admin' }) {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '1h' });
}

describe('QueueX Auth, Calendar & Work Schedule API', () => {
  let db;
  let app;
  let adminToken;
  let clientToken;

  beforeEach(() => {
    process.env.ADMIN_SECRET_PASSWORD = 'super_secret_admin_2026';
    db = createInMemoryDb();
    app = createApp({ db });
    adminToken = makeToken({ id: 'admin', email: 'admin@queuex.uz', role: 'admin' });
    clientToken = makeToken({ id: 1, email: 'client@queuex.uz', role: 'client' });
  });

  it('registers client strictly, logs in client, and enforces admin secret login', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      full_name: 'Sardor Client',
      email: 'sardor@queuex.uz',
      password: 'password123',
      role: 'admin',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.user.role, 'client');

    const badAdminLogin = await request(app).post('/api/auth/admin-login').send({
      adminPassword: 'wrong_secret_password',
    });
    assert.equal(badAdminLogin.status, 401);

    const adminLogin = await request(app).post('/api/auth/admin-login').send({
      adminPassword: 'super_secret_admin_2026',
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.role, 'admin');
  });

  it('rejects assigning shifts on Sunday (weekday === 6) with 400 Bad Request', async () => {
    const sundayShift = await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 6, start_time: '10:00', end_time: '16:00' });
    assert.equal(sundayShift.status, 400);
    assert.match(sundayShift.body.error, /Воскресенье/);
  });

  it('returns monthly calendar for client and admin, and restricts holiday/schedule edits to admin', async () => {
    await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 0, start_time: '09:00', end_time: '18:00' });

    const clientHolidayAttempt = await request(app)
      .post('/api/holidays')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ date: '2026-12-25', title: 'Тест', type: 'rest' });
    assert.equal(clientHolidayAttempt.status, 403);

    const addHoliday = await request(app)
      .post('/api/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-12-25', title: 'Корпоративный день отдыха', type: 'rest' });
    assert.equal(addHoliday.status, 201);

    const calendarRes = await request(app)
      .get('/api/calendar?month=2026-12')
      .set('Authorization', `Bearer ${clientToken}`);
    assert.equal(calendarRes.status, 200);
    assert.equal(calendarRes.body.staff.length, 6);
    assert.equal(calendarRes.body.days.length, 31);

    const dec8 = calendarRes.body.days.find((d) => d.date === '2026-12-08');
    assert.equal(dec8.is_closed, true);
    assert.equal(dec8.holiday.title, 'День Конституции');

    const dec6 = calendarRes.body.days.find((d) => d.date === '2026-12-06');
    assert.equal(dec6.is_sunday, true);
    assert.equal(dec6.is_closed, true);

    const dec7 = calendarRes.body.days.find((d) => d.date === '2026-12-07');
    assert.equal(dec7.weekday, 0);
    assert.equal(dec7.is_closed, false);
    assert.equal(dec7.shifts[0].staff_name, 'Jamshid Karimov');

    const delHoliday = await request(app)
      .delete(`/api/holidays/${addHoliday.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delHoliday.status, 200);
  });

  it('creates working hours (201), rejects overlaps (409), and validates start < end (400)', async () => {
    const first = await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 0, start_time: '09:00', end_time: '13:00' });
    assert.equal(first.status, 201);

    const overlap = await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 0, start_time: '12:00', end_time: '15:00' });
    assert.equal(overlap.status, 409);

    const reversed = await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 2, start_time: '18:00', end_time: '09:00' });
    assert.equal(reversed.status, 400);
  });
});

describe('QueueX Staff, Calendar & Holidays (PostgreSQL SQL via PGlite)', () => {
  let db;
  let app;

  before(async () => {
    process.env.ADMIN_SECRET_PASSWORD = 'super_secret_admin_2026';
    db = await createPgliteDb('memory://');
    app = createApp({ db });
  });

  after(async () => {
    await db.end();
  });

  it('executes migrations, seeds 12 staff with staggered Mon-Sat shifts, and serves /api/calendar', async () => {
    const adminAuth = await request(app).post('/api/auth/admin-login').send({
      adminPassword: 'super_secret_admin_2026',
    });
    assert.equal(adminAuth.status, 200);
    const adminToken = adminAuth.body.token;

    const staffRes = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(staffRes.status, 200);
    assert.equal(staffRes.body.staff.length, 12);
    assert.ok(staffRes.body.staff.some((s) => s.name === 'Azizbek Tursunov'));
    assert.ok(staffRes.body.staff.some((s) => s.name === 'Nodira Islomova'));

    const sundayAttempt = await request(app)
      .post('/api/staff/1/working-hours')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ weekday: 6, start_time: '09:00', end_time: '18:00' });
    assert.equal(sundayAttempt.status, 400);

    const dayOff = await request(app)
      .post('/api/staff/1/days-off')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-12-14' });
    assert.equal(dayOff.status, 201);

    const calendarRes = await request(app)
      .get('/api/calendar?month=2026-12')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(calendarRes.status, 200);
    assert.equal(calendarRes.body.holidays.length, 2);

    const dec14 = calendarRes.body.days.find((d) => d.date === '2026-12-14');
    const jamshidShift = dec14.shifts.find((shift) => shift.staff_name === 'Jamshid Karimov');
    assert.ok(jamshidShift);
    assert.equal(jamshidShift.is_day_off, true);
    assert.ok(dec14.shifts.some((shift) => shift.staff_name === 'Rustam Aliev'));
    assert.ok(dec14.shifts.some((shift) => shift.staff_role !== 'Dental Specialist'));

    const dec12 = calendarRes.body.days.find((d) => d.date === '2026-12-12');
    const dilnozaShift = dec12.shifts.find((shift) => shift.staff_name === 'Dilnoza Khakimova');
    assert.ok(dilnozaShift);
    assert.equal(dilnozaShift.start_time, '10:00');
    assert.equal(dilnozaShift.end_time, '17:00');

    const dec13 = calendarRes.body.days.find((d) => d.date === '2026-12-13');
    assert.equal(dec13.is_sunday, true);
    assert.equal(dec13.is_closed, true);
    assert.equal(dec13.shifts.length, 0);

    const dec31 = calendarRes.body.days.find((d) => d.date === '2026-12-31');
    assert.equal(dec31.holiday.type, 'rest');
    assert.equal(dec31.is_closed, true);
  });

  it('shares booking status, prevents duplicate slots, and keeps client details private', async () => {
    const adminAuth = await request(app).post('/api/auth/admin-login').send({
      adminPassword: 'super_secret_admin_2026',
    });
    const adminToken = adminAuth.body.token;

    const clients = await Promise.all([
      request(app).post('/api/auth/register').send({
        full_name: 'First Booking Client',
        email: 'booking-one@queuex.uz',
        password: 'password123',
      }),
      request(app).post('/api/auth/register').send({
        full_name: 'Second Booking Client',
        email: 'booking-two@queuex.uz',
        password: 'password123',
      }),
    ]);
    assert.deepEqual(clients.map((response) => response.status), [201, 201]);

    const date = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000);
    while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1);
    const dateIso = date.toISOString().slice(0, 10);
    const authHeaders = clients.map((response) => ({
      Authorization: `Bearer ${response.body.token}`,
    }));

    const availability = await request(app)
      .get(`/api/bookings/availability?date=${dateIso}`)
      .set(authHeaders[0]);
    assert.equal(availability.status, 200);
    assert.ok(availability.body.staff.name);
    assert.ok(availability.body.slots.some((slot) => slot.available));

    const slot = availability.body.slots.find((item) => item.available).start_time;
    const attempts = await Promise.all(
      authHeaders.map((headers) =>
        request(app)
          .post('/api/bookings')
          .set(headers)
          .send({ date: dateIso, start_time: slot })
      )
    );
    assert.equal(attempts.filter((response) => response.status === 201).length, 1);
    assert.equal(attempts.filter((response) => response.status === 409).length, 1);

    const ownerIndex = attempts.findIndex((response) => response.status === 201);
    const owner = clients[ownerIndex].body.user;
    const publicBookings = await request(app)
      .get(`/api/bookings?date=${dateIso}`)
      .set(authHeaders[1 - ownerIndex]);
    assert.equal(publicBookings.status, 200);
    assert.equal(publicBookings.body.appointments.length, 1);
    assert.equal(publicBookings.body.appointments[0].is_mine, false);
    assert.equal('client_name' in publicBookings.body.appointments[0], false);
    assert.equal('client_email' in publicBookings.body.appointments[0], false);

    const ownerBookings = await request(app)
      .get(`/api/bookings?date=${dateIso}`)
      .set(authHeaders[ownerIndex]);
    assert.equal(ownerBookings.body.appointments[0].is_mine, true);

    const adminBookings = await request(app)
      .get(`/api/bookings?date=${dateIso}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminBookings.status, 200);
    assert.equal(adminBookings.body.appointments[0].client_name, owner.full_name);

    const calendar = await request(app)
      .get(`/api/calendar?month=${dateIso.slice(0, 7)}`)
      .set(authHeaders[0]);
    const bookedDay = calendar.body.days.find((day) => day.date === dateIso);
    assert.equal(bookedDay.booked_count, 1);

    const refreshedAvailability = await request(app)
      .get(`/api/bookings/availability?date=${dateIso}`)
      .set(authHeaders[1 - ownerIndex]);
    assert.equal(
      refreshedAvailability.body.slots.find((item) => item.start_time === slot).available,
      false
    );
  });
});
