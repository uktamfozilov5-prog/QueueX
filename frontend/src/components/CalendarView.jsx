import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createDayOff,
  createHoliday,
  createBooking,
  cancelBooking,
  deleteDayOff,
  deleteHoliday,
  fetchBookingAvailability,
  fetchBookings,
  fetchCalendar,
} from '../api/scheduleApi';

const WEEKDAY_HEADERS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function getTashkentDateParts() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function getCurrentMonth() {
  const { year, month } = getTashkentDateParts();
  return `${year}-${month}`;
}

function getTodayIso() {
  const { year, month, day } = getTashkentDateParts();
  return `${year}-${month}-${day}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateObj);
}

function formatFullDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
    timeZone: 'UTC',
  }).format(dateObj);
}

function formatSpecialistCount(count) {
  const remainder100 = count % 100;
  const remainder10 = count % 10;
  const word =
    remainder100 >= 11 && remainder100 <= 14
      ? 'специалистов'
      : remainder10 === 1
        ? 'специалист'
        : remainder10 >= 2 && remainder10 <= 4
          ? 'специалиста'
          : 'специалистов';
  return `${count} ${word}`;
}

export default function CalendarView({ isAdmin, onNotify }) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [month, setMonth] = useState(() => getCurrentMonth());
  const [calendarData, setCalendarData] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [loading, setLoading] = useState(true);
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayType, setHolidayType] = useState('holiday');
  const [busyKey, setBusyKey] = useState(null);
  const [bookingAvailability, setBookingAvailability] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
  const [bookingLoading, setBookingLoading] = useState(true);
  const [bookingError, setBookingError] = useState('');
  const [bookingBusy, setBookingBusy] = useState(null);
  const [bookingRefreshKey, setBookingRefreshKey] = useState(0);

  const loadCalendar = useCallback(
    async (targetMonth) => {
      setLoading(true);
      try {
        const data = await fetchCalendar(targetMonth);
        setCalendarData(data);
        setSelectedDate((prev) =>
          prev && prev.startsWith(targetMonth)
            ? prev
            : `${targetMonth}-01`
        );
      } catch (error) {
        if (error.status !== 401) {
          onNotify({ type: 'error', text: error.message });
        }
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadCalendar(month);
  }, [month, loadCalendar]);

  useEffect(() => {
    let active = true;

    setSelectedSlot('');

    async function refreshBookings() {
      try {
        const [availability, bookingData] = await Promise.all([
          fetchBookingAvailability(selectedDate),
          fetchBookings(selectedDate),
        ]);
        if (!active) return;

        const dayBookings = bookingData.appointments || [];
        setBookingAvailability(availability);
        setBookings(dayBookings);
        setBookingError('');
        setSelectedSlot((current) => {
          const currentSlot = availability.slots.find((slot) => slot.start_time === current);
          return current && !currentSlot?.available ? '' : current;
        });
        setCalendarData((current) =>
          current
            ? {
                ...current,
                days: current.days.map((day) =>
                  day.date === selectedDate
                    ? { ...day, booked_count: dayBookings.length }
                    : day
                ),
              }
            : current
        );
      } catch (error) {
        if (active) setBookingError(error.message);
      } finally {
        if (active) setBookingLoading(false);
      }
    }

    setBookingLoading(true);
    refreshBookings();
    const intervalId = window.setInterval(refreshBookings, 15000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [selectedDate, bookingRefreshKey]);

  const leadingPadding = useMemo(() => {
    if (!calendarData?.days?.length) return 0;
    return calendarData.days[0].weekday;
  }, [calendarData]);

  const selectedDay = useMemo(() => {
    if (!calendarData?.days) return null;
    return (
      calendarData.days.find((d) => d.date === selectedDate) ||
      calendarData.days[0] ||
      null
    );
  }, [calendarData, selectedDate]);

  const filteredShifts = useMemo(() => {
    const query = staffSearch.trim().toLocaleLowerCase('ru');
    return (selectedDay?.shifts || []).filter((shift) =>
      `${shift.staff_name} ${shift.staff_role}`.toLocaleLowerCase('ru').includes(query)
    );
  }, [selectedDay, staffSearch]);

  async function handleAddHoliday(event) {
    event.preventDefault();
    if (!isAdmin || !selectedDay) return;

    if (!holidayTitle.trim()) {
      onNotify({ type: 'error', text: 'Введите название праздника или дня отдыха' });
      return;
    }

    setBusyKey('add-holiday');
    try {
      await createHoliday({
        date: selectedDay.date,
        title: holidayTitle.trim(),
        type: holidayType,
      });
      setHolidayTitle('');
      onNotify({ type: 'success', text: `Добавлено событие на ${selectedDay.date}` });
      await loadCalendar(month);
    } catch (error) {
      onNotify({ type: 'error', text: error.message });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteHoliday(id) {
    if (!isAdmin) return;
    setBusyKey(`del-holiday-${id}`);
    try {
      await deleteHoliday(id);
      onNotify({ type: 'success', text: 'Праздничный день удалён' });
      await loadCalendar(month);
    } catch (error) {
      onNotify({ type: 'error', text: error.message });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTogglePersonalDayOff(staffId, date, existingDayOffId) {
    if (!isAdmin) return;
    setBusyKey(`toggle-dayoff-${staffId}`);
    try {
      if (existingDayOffId) {
        await deleteDayOff(existingDayOffId);
        onNotify({ type: 'success', text: `Отгул ${date} отменён` });
      } else {
        await createDayOff(staffId, date);
        onNotify({ type: 'success', text: `Назначен отгул на ${date}` });
      }
      await loadCalendar(month);
    } catch (error) {
      onNotify({ type: 'error', text: error.message });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateBooking() {
    if (!selectedSlot || !selectedDay) return;
    setBookingBusy('create');
    try {
      const { appointment } = await createBooking({
        date: selectedDay.date,
        start_time: selectedSlot,
      });
      setSelectedSlot('');
      setBookingRefreshKey((current) => current + 1);
      await loadCalendar(month);
      onNotify({
        type: 'success',
        text: `Запись подтверждена: ${appointment.date}, ${appointment.start_time} · ${appointment.staff_name}`,
      });
    } catch (error) {
      setBookingRefreshKey((current) => current + 1);
      onNotify({ type: 'error', text: error.message });
    } finally {
      setBookingBusy(null);
    }
  }

  async function handleCancelBooking(bookingId) {
    setBookingBusy(`cancel-${bookingId}`);
    try {
      await cancelBooking(bookingId);
      setBookingRefreshKey((current) => current + 1);
      await loadCalendar(month);
      onNotify({ type: 'success', text: 'Запись отменена' });
    } catch (error) {
      setBookingRefreshKey((current) => current + 1);
      onNotify({ type: 'error', text: error.message });
    } finally {
      setBookingBusy(null);
    }
  }

  return (
    <div className="calendar-layout app-enter">
      <section className="panel calendar-panel">
        <div className="calendar-toolbar">
          <div>
            <h2 className="calendar-month-title">{formatMonthTitle(month)}</h2>
            <p className="panel-subtitle">
              График 12 специалистов с разными сменами · Воскресенье — общий выходной
            </p>
          </div>

          <div className="calendar-nav">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setMonth((prev) => shiftMonth(prev, -1))}
            >
              ←
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                const current = getCurrentMonth();
                setMonth(current);
                setSelectedDate(todayIso);
              }}
            >
              Сегодня
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setMonth((prev) => shiftMonth(prev, 1))}
            >
              →
            </button>
          </div>
        </div>

        <div className="legend-row">
          <span className="legend-item">
            <span className="legend-dot is-working" />
            Рабочий день
          </span>
          <span className="legend-item">
            <span className="legend-dot is-holiday" />
            Праздник (Узбекистан)
          </span>
          <span className="legend-item">
            <span className="legend-dot is-rest" />
            День отдыха / Отгул
          </span>
          <span className="legend-item">
            <span className="legend-dot is-sunday" />
            Воскресенье (Closed)
          </span>
        </div>

        <div className="calendar-weekdays">
          {WEEKDAY_HEADERS.map((label, idx) => (
            <div
              key={label}
              className={`calendar-weekday-head ${idx === 6 ? 'is-sunday' : ''}`}
            >
              {label}
            </div>
          ))}
        </div>

        {loading && !calendarData ? (
          <div className="empty-state">Загрузка календаря...</div>
        ) : (
          <div className="calendar-grid">
            {Array.from({ length: leadingPadding }).map((_, idx) => (
              <div key={`pad-${idx}`} className="calendar-cell is-empty" />
            ))}

            {(calendarData?.days || []).map((day) => {
              const isSelected = selectedDay?.date === day.date;
              const isToday = day.date === todayIso;
              const hasDayOff = day.shifts.some((s) => s.is_day_off);
              const primaryShift =
                day.shifts.find((shift) => shift.staff_role === 'Dental Specialist') ||
                day.shifts[0];

              let statusClass = 'is-working';
              if (day.is_sunday) {
                statusClass = 'is-sunday';
              } else if (day.holiday?.type === 'holiday') {
                statusClass = 'is-holiday';
              } else if (day.holiday?.type === 'rest') {
                statusClass = 'is-rest';
              } else if (hasDayOff) {
                statusClass = 'is-dayoff';
              }

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`calendar-cell ${statusClass} ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                >
                  <div className="cell-top">
                    <span className="cell-number">{day.day}</span>
                    {isToday && <span className="today-tag">Сегодня</span>}
                  </div>

                  {day.is_sunday ? (
                    <div className="cell-pill is-sunday">Closed</div>
                  ) : day.holiday ? (
                    <div className={`cell-pill ${day.holiday.type === 'holiday' ? 'is-holiday' : 'is-rest'}`}>
                      {day.holiday.title}
                    </div>
                  ) : primaryShift ? (
                    <div className="cell-shift">
                      <span className="cell-staff-name">
                        {primaryShift.staff_name}
                      </span>
                      <span className="cell-shift-hours">
                        {primaryShift.is_day_off
                          ? 'Отгул'
                          : `${primaryShift.start_time}–${primaryShift.end_time}`}
                      </span>
                    </div>
                  ) : (
                    <div className="cell-pill is-muted">Нет смен</div>
                  )}
                  {primaryShift && day.shifts.length > 1 && (
                    <div className="cell-shift-hours">
                      +{day.shifts.length - 1} специалистов
                    </div>
                  )}
                  {day.booked_count > 0 && (
                    <div className="cell-booked-count">Записей: {day.booked_count}</div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <aside className="panel day-inspector">
        {selectedDay ? (
          <>
            <div className="inspector-header">
              <div className="inspector-eyebrow">{selectedDay.date}</div>
              <h2>{formatFullDate(selectedDay.date)}</h2>
            </div>

            {selectedDay.is_sunday ? (
              <div className="inspector-status is-sunday">
                <strong>Воскресенье — общий выходной (Closed)</strong>
                <p>Платформа QueueX закрыта по воскресеньям. Ни один специалист не принимает клиентов.</p>
              </div>
            ) : selectedDay.holiday ? (
              <div className={`inspector-status ${selectedDay.holiday.type === 'holiday' ? 'is-holiday' : 'is-rest'}`}>
                <strong>
                  {selectedDay.holiday.type === 'holiday' ? 'Праздничный день' : 'День отдыха'}: {selectedDay.holiday.title}
                </strong>
                <p>В этот день салон не работает по общему календарю.</p>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn-danger-ghost"
                    onClick={() => handleDeleteHoliday(selectedDay.holiday.id)}
                    disabled={busyKey === `del-holiday-${selectedDay.holiday.id}`}
                  >
                    Удалить отметку праздника
                  </button>
                )}
              </div>
            ) : (
              <div className="inspector-shifts">
                <div className="staff-list-heading">
                  <h3 className="section-label">Специалисты дня</h3>
                  <span>{formatSpecialistCount(selectedDay.shifts.length)}</span>
                </div>
                {selectedDay.shifts.length === 0 ? (
                  <div className="empty-state">На этот день смены не назначены</div>
                ) : (
                  <>
                    <label className="staff-search">
                      <svg aria-hidden="true" viewBox="0 0 20 20">
                        <circle cx="8.75" cy="8.75" r="5.75" />
                        <path d="m13 13 4 4" />
                      </svg>
                      <input
                        type="search"
                        value={staffSearch}
                        onChange={(event) => setStaffSearch(event.target.value)}
                        placeholder="Найти специалиста"
                        aria-label="Найти специалиста"
                      />
                    </label>
                    <div className="staff-list-shell">
                      <div className="staff-list-scroll">
                        {filteredShifts.length === 0 ? (
                          <div className="staff-search-empty">Совпадений не найдено</div>
                        ) : (
                          filteredShifts.map((shift) => {
                            const existingDayOff = selectedDay.days_off.find(
                              (d) => d.staff_id === shift.staff_id
                            );
                            return (
                              <div key={shift.id} className="inspector-shift-card">
                                <div className={`inspector-staff-row ${isAdmin ? 'is-admin' : ''}`}>
                                  <img className="staff-avatar" src={shift.staff_avatar_url || `/avatars/staff-${shift.staff_id}.svg`} alt={shift.staff_name} />
                                  <div className="inspector-staff-meta">
                                    <div className="staff-name">{shift.staff_name}</div>
                                    <div className="staff-role">{shift.staff_role}</div>
                                    {shift.staff_phone && (
                                      <div className="staff-phone-row">
                                        <a
                                          href={`tel:${shift.staff_phone.replace(/[\s()-]/g, '')}`}
                                          aria-label={`Позвонить: ${shift.staff_phone}`}
                                          title={shift.staff_phone}
                                        >
                                          {shift.staff_phone}
                                        </a>
                                        <button type="button" className="copy-phone" onClick={() => { navigator.clipboard?.writeText(shift.staff_phone); onNotify({ type: 'success', text: 'Номер скопирован' }); }} aria-label="Скопировать номер">⧉</button>
                                      </div>
                                    )}
                                  </div>
                                  <span className={`shift-time-badge ${shift.is_day_off ? 'is-off' : ''}`}>
                                    {shift.is_day_off
                                      ? 'Отгул'
                                      : `${shift.start_time}–${shift.end_time}`}
                                  </span>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      className={`shift-dayoff-action ${existingDayOff ? 'is-active' : ''}`}
                                      onClick={() =>
                                        handleTogglePersonalDayOff(
                                          shift.staff_id,
                                          selectedDay.date,
                                          existingDayOff?.id
                                        )
                                      }
                                      disabled={busyKey === `toggle-dayoff-${shift.staff_id}`}
                                      aria-label={existingDayOff ? 'Отменить отгул' : 'Назначить отгул на эту дату'}
                                      title={existingDayOff ? 'Отменить отгул' : 'Назначить отгул на эту дату'}
                                    >
                                      {existingDayOff ? 'Вернуть' : 'Отгул'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <section className="booking-panel" aria-live="polite">
              <div className="booking-panel-heading">
                <h3 className="section-label">Онлайн-запись к стоматологу</h3>
                <span>Обновление каждые 15 сек.</span>
              </div>

              {bookingLoading ? (
                <div className="empty-state">Проверяем свободное время...</div>
              ) : bookingError ? (
                <div className="inline-error" role="alert">
                  Не удалось обновить записи: {bookingError}. Повторная проверка через 15 секунд.
                </div>
              ) : (
                <>
                  {bookingAvailability?.staff && (
                    <div className="booking-doctor">
                      <img
                        className="staff-avatar"
                        src={bookingAvailability.staff.avatar_url || `/avatars/staff-${bookingAvailability.staff.id}.svg`}
                        alt={bookingAvailability.staff.name}
                      />
                      <div>
                        <strong>{bookingAvailability.staff.name}</strong>
                        <span>{bookingAvailability.staff.branch}</span>
                        {bookingAvailability.shift && (
                          <span>
                            Смена {bookingAvailability.shift.start_time}–{bookingAvailability.shift.end_time}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {bookingAvailability?.is_closed ? (
                    <div className="inspector-status is-rest">
                      <strong>Запись на эту дату недоступна</strong>
                      <p>{bookingAvailability.closed_reason}</p>
                    </div>
                  ) : bookingAvailability?.slots?.length ? (
                    <>
                      {!isAdmin && (
                        <>
                          <p className="booking-hint">Выберите свободное время. Занятые слоты заблокированы.</p>
                          <div className="booking-slot-grid">
                            {bookingAvailability.slots.map((slot) => (
                              <button
                                key={slot.start_time}
                                type="button"
                                className={`booking-slot ${!slot.available ? 'is-booked' : ''} ${selectedSlot === slot.start_time ? 'is-selected' : ''}`}
                                disabled={!slot.available || bookingBusy !== null}
                                onClick={() => setSelectedSlot(slot.start_time)}
                              >
                                {slot.start_time}
                                <span>{slot.available ? 'Свободно' : 'Занято'}</span>
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            className="btn-netflix full-width booking-submit"
                            disabled={
                              !selectedSlot ||
                              !bookingAvailability.slots.some(
                                (slot) => slot.start_time === selectedSlot && slot.available
                              ) ||
                              bookingBusy !== null ||
                              Boolean(bookingError)
                            }
                            onClick={handleCreateBooking}
                          >
                            {bookingBusy === 'create'
                              ? 'Подтверждаем...'
                              : 'Записаться на выбранное время'}
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="empty-state">Свободных слотов на эту дату нет</div>
                  )}

                  <div className="booking-list">
                    <h4 className="section-label">
                      {isAdmin ? 'Записи на день' : 'Занятые слоты'}
                    </h4>
                    {bookings.length === 0 ? (
                      <p className="booking-empty">На эту дату записей пока нет.</p>
                    ) : (
                      bookings.map((booking) => (
                        <div key={booking.id} className="booking-row">
                          <div>
                            <strong>{booking.start_time}–{booking.end_time}</strong>
                            <span>{booking.staff_name}</span>
                            {isAdmin ? (
                              <small>{booking.client_name} · {booking.client_email}</small>
                            ) : (
                              <small>{booking.is_mine ? 'Ваша запись' : 'Время занято'}</small>
                            )}
                          </div>
                          {(isAdmin || booking.is_mine) && (
                            <button
                              type="button"
                              className="btn-danger-ghost"
                              disabled={bookingBusy !== null}
                              onClick={() => handleCancelBooking(booking.id)}
                            >
                              {bookingBusy === `cancel-${booking.id}` ? 'Отмена...' : 'Отменить'}
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>

            {isAdmin && !selectedDay.is_sunday && !selectedDay.holiday && (
              <form className="holiday-create-form" onSubmit={handleAddHoliday}>
                <h3 className="section-label">Отметить дату как выходной</h3>
                <input
                  type="text"
                  placeholder="Название (напр. День отдыха)"
                  value={holidayTitle}
                  onChange={(event) => setHolidayTitle(event.target.value)}
                  maxLength={100}
                />
                <div className="holiday-type-row">
                  <button
                    type="button"
                    className={`role-pill ${holidayType === 'holiday' ? 'is-active' : ''}`}
                    onClick={() => setHolidayType('holiday')}
                  >
                    Праздник
                  </button>
                  <button
                    type="button"
                    className={`role-pill ${holidayType === 'rest' ? 'is-active' : ''}`}
                    onClick={() => setHolidayType('rest')}
                  >
                    День отдыха
                  </button>
                </div>
                <button
                  type="submit"
                  className="btn-netflix full-width"
                  disabled={busyKey === 'add-holiday'}
                >
                  {busyKey === 'add-holiday' ? 'Сохранение...' : 'Сохранить выходной день'}
                </button>
              </form>
            )}

            <details className="month-holidays-box">
              <summary>
                <span className="holiday-summary-icon" aria-hidden="true">▦</span>
                <span>Праздники и дни отдыха</span>
                <span className="holiday-count">{(calendarData?.holidays || []).length}</span>
              </summary>
              <div className="month-holidays-content">
                {(calendarData?.holidays || []).length === 0 ? (
                  <div className="empty-state">В этом месяце праздников нет</div>
                ) : (
                  <ul className="days-off-list">
                    {calendarData.holidays.map((item) => (
                      <li
                        key={item.id}
                        className="day-off-item is-clickable"
                        onClick={() => setSelectedDate(item.date)}
                      >
                        <div>
                          <div className="day-off-date">{item.title}</div>
                          <div className="day-off-iso">
                            {item.date} · {item.type === 'holiday' ? 'Праздник' : 'День отдыха'}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
            {(selectedDay.is_sunday || selectedDay.holiday) && <div className="support-card"><strong>Связь с администратором QueueX</strong><a href="https://t.me/Callm7" target="_blank" rel="noreferrer">✈ Telegram @Callm7</a><a href="tel:+998712007700">+998 71 200-77-00 · Ташкент</a><small>Вопросы по записи, переносу смены или праздничным дням — пишите в Telegram: <b>@Callm7</b>.</small></div>}
          </>
        ) : (
          <div className="empty-state">Выберите день в календаре</div>
        )}
      </aside>
    </div>
  );
}
