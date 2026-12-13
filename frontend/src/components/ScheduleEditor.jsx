import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createDayOff,
  createWorkingHour,
  deleteDayOff,
  deleteWorkingHour,
  fetchStaff,
  fetchStaffSchedule,
} from '../api/scheduleApi';
import CalendarView from './CalendarView';

const WEEKDAYS = [
  { index: 0, label: 'Понедельник', short: 'Пн', uz: 'Dushanba' },
  { index: 1, label: 'Вторник', short: 'Вт', uz: 'Seshanba' },
  { index: 2, label: 'Среда', short: 'Ср', uz: 'Chorshanba' },
  { index: 3, label: 'Четверг', short: 'Чт', uz: 'Payshanba' },
  { index: 4, label: 'Пятница', short: 'Пт', uz: 'Juma' },
  { index: 5, label: 'Суббота', short: 'Сб', uz: 'Shanba' },
  { index: 6, label: 'Воскресенье', short: 'Вс', uz: 'Yakshanba' },
];

const FALLBACK_STAFF = [
  { id: 1, name: 'Jamshid Karimov', role: 'Barber & Stylist', branch: 'Ташкент · Центр', avatar: 'JK', assigned_weekday: 0 },
  { id: 2, name: 'Malika Saidova', role: 'Brow Artist', branch: 'Ташкент · Центр', avatar: 'MS', assigned_weekday: 1 },
  { id: 3, name: 'Timur Rakhmanov', role: 'Senior Barber', branch: 'Ташкент · Чиланзар', avatar: 'TR', assigned_weekday: 2 },
  { id: 4, name: 'Zarina Yusupova', role: 'Nail Technician', branch: 'Ташкент · Юнусабад', avatar: 'ZY', assigned_weekday: 3 },
  { id: 5, name: 'Rustam Aliev', role: 'Dental Specialist', branch: 'Ташкент · Центр', avatar: 'RA', assigned_weekday: 4 },
  { id: 6, name: 'Dilnoza Khakimova', role: 'Cosmetologist', branch: 'Ташкент · Мирабад', avatar: 'DK', assigned_weekday: 5 },
  { id: 7, name: 'Azizbek Tursunov', role: 'Barber', branch: 'Ташкент · Чиланзар', avatar: 'AT', assigned_weekday: 0 },
  { id: 8, name: 'Madina Karimova', role: 'Brow Artist', branch: 'Ташкент · Центр', avatar: 'MK', assigned_weekday: 1 },
  { id: 9, name: 'Sardor Rakhimov', role: 'Stylist', branch: 'Ташкент · Юнусабад', avatar: 'SR', assigned_weekday: 2 },
  { id: 10, name: 'Aziza Tursunova', role: 'Nail Technician', branch: 'Ташкент · Мирабад', avatar: 'AT', assigned_weekday: 3 },
  { id: 11, name: 'Bekzod Umarov', role: 'Dental Specialist', branch: 'Ташкент · Центр', avatar: 'BU', assigned_weekday: 4 },
  { id: 12, name: 'Nodira Islomova', role: 'Cosmetologist', branch: 'Ташкент · Чиланзар', avatar: 'NI', assigned_weekday: 5 },
];

const INITIAL_DRAFTS = Object.fromEntries(
  WEEKDAYS.map((day) => [day.index, { start_time: '09:00', end_time: '18:00' }])
);

function formatDateLabel(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dateObj);
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function ScheduleEditor({ user, onLogout, onNotify }) {
  const [activeView, setActiveView] = useState('calendar');
  const [staffList, setStaffList] = useState(FALLBACK_STAFF);
  const [selectedStaffId, setSelectedStaffId] = useState(1);
  const [customStaffInput, setCustomStaffInput] = useState('1');
  const [workingHours, setWorkingHours] = useState([]);
  const [daysOff, setDaysOff] = useState([]);
  const [drafts, setDrafts] = useState(INITIAL_DRAFTS);
  const [dayOffDate, setDayOffDate] = useState(getTodayIso());
  const [loading, setLoading] = useState(true);
  const [submittingKey, setSubmittingKey] = useState(null);
  const [dayErrors, setDayErrors] = useState({});
  const [dayOffError, setDayOffError] = useState('');

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    let active = true;
    fetchStaff()
      .then((res) => {
        if (active && Array.isArray(res.staff) && res.staff.length > 0) {
          setStaffList(res.staff);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadSchedule = useCallback(
    async (staffId) => {
      setLoading(true);
      setDayErrors({});
      setDayOffError('');

      try {
        const data = await fetchStaffSchedule(staffId);
        setWorkingHours(data.working_hours || []);
        setDaysOff(data.days_off || []);
      } catch (error) {
        setWorkingHours([]);
        setDaysOff([]);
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
    loadSchedule(selectedStaffId);
  }, [selectedStaffId, loadSchedule]);

  const activeStaff = useMemo(
    () =>
      staffList.find((item) => item.id === selectedStaffId) || {
        id: selectedStaffId,
        name: `Специалист #${selectedStaffId}`,
        role: 'Мастер',
        branch: 'Ташкент',
        avatar: `#${selectedStaffId}`,
      },
    [staffList, selectedStaffId]
  );

  const shiftsByWeekday = useMemo(() => {
    const grouped = new Map(WEEKDAYS.map((day) => [day.index, []]));
    for (const shift of workingHours) {
      if (grouped.has(shift.weekday)) {
        grouped.get(shift.weekday).push(shift);
      }
    }
    return grouped;
  }, [workingHours]);

  function handleSelectStaff(id) {
    setSelectedStaffId(id);
    setCustomStaffInput(String(id));
  }

  function handleCustomStaffSubmit(event) {
    event.preventDefault();
    const parsed = Number(customStaffInput);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      onNotify({
        type: 'error',
        text: 'ID сотрудника должен быть положительным целым числом',
      });
      return;
    }
    setSelectedStaffId(parsed);
  }

  function handleDraftChange(weekday, field, value) {
    setDrafts((prev) => ({
      ...prev,
      [weekday]: {
        ...prev[weekday],
        [field]: value,
      },
    }));
    setDayErrors((prev) => {
      if (!prev[weekday]) return prev;
      const next = { ...prev };
      delete next[weekday];
      return next;
    });
  }

  async function handleAddShift(event, weekday) {
    event.preventDefault();
    if (!isAdmin) return;

    const draft = drafts[weekday];

    if (!draft?.start_time || !draft?.end_time) {
      setDayErrors((prev) => ({
        ...prev,
        [weekday]: 'Укажите время начала и окончания смены',
      }));
      return;
    }

    if (draft.start_time >= draft.end_time) {
      setDayErrors((prev) => ({
        ...prev,
        [weekday]: 'Время начала должно быть строго меньше времени окончания',
      }));
      return;
    }

    setSubmittingKey(`add-shift-${weekday}`);

    try {
      const created = await createWorkingHour(selectedStaffId, {
        weekday,
        start_time: draft.start_time,
        end_time: draft.end_time,
      });

      setWorkingHours((prev) =>
        [...prev, created].sort((a, b) =>
          a.weekday !== b.weekday
            ? a.weekday - b.weekday
            : a.start_time.localeCompare(b.start_time)
        )
      );
      onNotify({
        type: 'success',
        text: `Смена ${created.start_time}–${created.end_time} добавлена`,
      });
    } catch (error) {
      const prefix = error.status === 409 ? 'Конфликт расписания: ' : '';
      setDayErrors((prev) => ({
        ...prev,
        [weekday]: `${prefix}${error.message}`,
      }));
    } finally {
      setSubmittingKey(null);
    }
  }

  async function handleDeleteShift(shiftId) {
    if (!isAdmin) return;
    setSubmittingKey(`del-shift-${shiftId}`);

    try {
      await deleteWorkingHour(shiftId);
      setWorkingHours((prev) => prev.filter((item) => item.id !== shiftId));
      onNotify({ type: 'success', text: 'Рабочий интервал удалён' });
    } catch (error) {
      onNotify({ type: 'error', text: error.message });
    } finally {
      setSubmittingKey(null);
    }
  }

  async function handleAddDayOff(event) {
    event.preventDefault();
    if (!isAdmin) return;
    setDayOffError('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayOffDate)) {
      setDayOffError('Выберите корректную дату в формате YYYY-MM-DD');
      return;
    }

    setSubmittingKey('add-day-off');

    try {
      const created = await createDayOff(selectedStaffId, dayOffDate);
      setDaysOff((prev) =>
        [...prev, created].sort((a, b) => a.date.localeCompare(b.date))
      );
      onNotify({
        type: 'success',
        text: `Выходной ${created.date} добавлен`,
      });
    } catch (error) {
      const prefix = error.status === 409 ? 'Дубликат: ' : '';
      setDayOffError(`${prefix}${error.message}`);
    } finally {
      setSubmittingKey(null);
    }
  }

  async function handleDeleteDayOff(dayOffId) {
    if (!isAdmin) return;
    setSubmittingKey(`del-day-off-${dayOffId}`);

    try {
      await deleteDayOff(dayOffId);
      setDaysOff((prev) => prev.filter((item) => item.id !== dayOffId));
      onNotify({ type: 'success', text: 'Выходной день удалён' });
    } catch (error) {
      onNotify({ type: 'error', text: error.message });
    } finally {
      setSubmittingKey(null);
    }
  }

  const activeDaysCount = useMemo(
    () => WEEKDAYS.filter((day) => (shiftsByWeekday.get(day.index) || []).length > 0).length,
    [shiftsByWeekday]
  );

  return (
    <div className="page-shell app-enter">
      <header className="topbar">
        <div className="brand-block">
          <div className="netflix-logo">QUEUEX</div>
          <div className="brand-divider" />
          <div>
            <div className="brand-eyebrow">Tashkent · Work Schedule</div>
            <h1 className="brand-title">Ish jadvali / Рабочий график</h1>
          </div>
        </div>

        <div className="topbar-right">
          <div className="view-switcher">
            <button
              type="button"
              className={`view-tab ${activeView === 'calendar' ? 'is-active' : ''}`}
              onClick={() => setActiveView('calendar')}
            >
              Календарь
            </button>
            <button
              type="button"
              className={`view-tab ${activeView === 'staff' ? 'is-active' : ''}`}
              onClick={() => setActiveView('staff')}
            >
              Специалисты ({staffList.length})
            </button>
          </div>

          <div className="user-bar">
            <div className="user-info">
              <span className="user-name">{user?.full_name}</span>
              <span className={`user-role-badge ${isAdmin ? 'is-admin' : 'is-client'}`}>
                {user?.role}
              </span>
            </div>
            <button type="button" className="btn-logout" onClick={onLogout}>
              Выйти
            </button>
          </div>
        </div>
      </header>

      <section className="dashboard-widgets" aria-label="Сводка QueueX">
        <article className="dashboard-widget"><span className="widget-icon">◷</span><span><strong>{staffList.length} специалистов</strong><small>Разные смены, Ташкент</small></span></article>
        <article className="dashboard-widget"><span className="widget-icon">✦</span><span><strong>График обновлён</strong><small>Выберите день для подробностей</small></span></article>
        <article className="dashboard-widget support-widget"><span className="widget-icon">↗</span><span><strong>Нужна помощь?</strong><small><a href="https://t.me/Callm7" target="_blank" rel="noreferrer">Написать @Callm7</a></small></span></article>
      </section>
      {!isAdmin && (
        <div className="readonly-banner">
          Выберите дату в календаре, чтобы записаться к дежурному стоматологу. Занятые слоты общие для всех клиентов и обновляются автоматически; управление расписанием доступно администратору.
        </div>
      )}

      {activeView === 'calendar' ? (
        <CalendarView isAdmin={isAdmin} onNotify={onNotify} />
      ) : (
        <>
          <section className="staff-panel">
            <div className="staff-list">
              {staffList.map((member) => {
                const isActive = member.id === selectedStaffId;
                return (
                  <button
                    key={member.id}
                    type="button"
                    className={`staff-card ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleSelectStaff(member.id)}
                  >
                    <img className="staff-avatar" src={member.avatar_url || `/avatars/staff-${member.id}.svg`} alt={member.name} />
                    <span className="staff-meta">
                      <span className="staff-name">
                        {member.name}
                      </span>
                      <span className="staff-role">{member.role}</span>
                      {member.phone && <span className="staff-phone-row"><a href={`tel:${member.phone.replace(/[\s()-]/g, '')}`} onClick={(event) => event.stopPropagation()}>{member.phone}</a><button type="button" className="copy-phone" onClick={(event) => { event.stopPropagation(); navigator.clipboard?.writeText(member.phone); onNotify({ type: 'success', text: 'Номер скопирован' }); }} aria-label="Скопировать номер">⧉</button></span>}
                    </span>
                  </button>
                );
              })}
            </div>

            <form className="staff-id-form" onSubmit={handleCustomStaffSubmit}>
              <label htmlFor="custom-staff-id">ID мастера</label>
              <div className="staff-id-controls">
                <input
                  id="custom-staff-id"
                  type="number"
                  min="1"
                  step="1"
                  value={customStaffInput}
                  onChange={(event) => setCustomStaffInput(event.target.value)}
                />
                <button type="submit" className="btn-secondary">
                  Открыть
                </button>
              </div>
            </form>
          </section>

          <main className="editor-grid">
            <section className="panel weekly-panel">
              <div className="panel-header">
                <div>
                  <h2>Недельное расписание ({activeDaysCount} раб. дн.)</h2>
                  <p className="panel-subtitle">
                    {activeStaff.name} · {activeStaff.role} · {activeStaff.branch} (ID #{activeStaff.id})
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => loadSchedule(selectedStaffId)}
                  disabled={loading}
                >
                  {loading ? 'Обновление...' : 'Обновить'}
                </button>
              </div>

              <div className="weekday-list">
                {WEEKDAYS.map((day) => {
                  const isSunday = day.index === 6;
                  const shifts = shiftsByWeekday.get(day.index) || [];
                  const draft = drafts[day.index];
                  const dayError = dayErrors[day.index];
                  const isSubmitting = submittingKey === `add-shift-${day.index}`;

                  if (isSunday) {
                    return (
                      <article
                        key={`${selectedStaffId}-${day.index}`}
                        style={{ '--stagger': day.index }}
                        className="weekday-card is-sunday-closed"
                      >
                        <div className="weekday-head">
                          <div className="weekday-title-group">
                            <span className="weekday-badge is-sunday">{day.short}</span>
                            <div>
                              <div className="weekday-name">{day.label}</div>
                              <div className="weekday-uz">{day.uz}</div>
                            </div>
                          </div>
                          <span className="shift-count is-sunday">
                            Общий выходной (Closed)
                          </span>
                        </div>
                        <p className="sunday-note">
                          Воскресенье — нерабочий день платформы QueueX для всех специалистов.
                        </p>
                      </article>
                    );
                  }

                  return (
                    <article
                      key={`${selectedStaffId}-${day.index}`}
                      style={{ '--stagger': day.index }}
                      className={`weekday-card ${shifts.length > 0 ? 'has-shifts' : ''}`}
                    >
                      <div className="weekday-head">
                        <div className="weekday-title-group">
                          <span className="weekday-badge">{day.short}</span>
                          <div>
                            <div className="weekday-name">{day.label}</div>
                            <div className="weekday-uz">{day.uz}</div>
                          </div>
                        </div>
                        <span className={`shift-count ${shifts.length > 0 ? 'is-active' : ''}`}>
                          {shifts.length > 0 && <span className="emerald-dot" />}
                          {shifts.length === 0
                            ? 'Свободный день'
                            : `${shifts.length} ${shifts.length === 1 ? 'смена' : 'смены'}`}
                        </span>
                      </div>

                      {shifts.length > 0 && (
                        <div className="shifts-row">
                          {shifts.map((shift) => (
                            <div key={shift.id} className="shift-chip">
                              <span className="emerald-dot" />
                              <span className="shift-time">
                                {shift.start_time} — {shift.end_time}
                              </span>
                              {isAdmin && (
                                <button
                                  type="button"
                                  className="shift-delete"
                                  onClick={() => handleDeleteShift(shift.id)}
                                  disabled={submittingKey === `del-shift-${shift.id}`}
                                >
                                  Удалить
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {isAdmin && (
                        <form
                          className="add-shift-form"
                          onSubmit={(event) => handleAddShift(event, day.index)}
                        >
                          <label className="time-field">
                            <span>Начало</span>
                            <input
                              type="time"
                              value={draft.start_time}
                              onChange={(event) =>
                                handleDraftChange(day.index, 'start_time', event.target.value)
                              }
                              required
                            />
                          </label>
                          <span className="time-separator">→</span>
                          <label className="time-field">
                            <span>Конец</span>
                            <input
                              type="time"
                              value={draft.end_time}
                              onChange={(event) =>
                                handleDraftChange(day.index, 'end_time', event.target.value)
                              }
                              required
                            />
                          </label>
                          <button
                            type="submit"
                            className="btn-netflix"
                            disabled={isSubmitting}
                          >
                            {isSubmitting ? 'Сохранение...' : '+ Добавить смену'}
                          </button>
                        </form>
                      )}

                      {dayError && (
                        <div className="inline-error" role="alert">
                          {dayError}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            <aside className="panel days-off-panel">
              <div className="panel-header">
                <div>
                  <h2>Персональные отгулы</h2>
                  <p className="panel-subtitle">
                    Исключения из графика мастера (days_off)
                  </p>
                </div>
              </div>

              {isAdmin && (
                <form className="day-off-form" onSubmit={handleAddDayOff}>
                  <label className="date-field" htmlFor="day-off-date">
                    <span>Дата выходного дня</span>
                    <input
                      id="day-off-date"
                      type="date"
                      value={dayOffDate}
                      onChange={(event) => {
                        setDayOffDate(event.target.value);
                        setDayOffError('');
                      }}
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn-netflix full-width"
                    disabled={submittingKey === 'add-day-off'}
                  >
                    {submittingKey === 'add-day-off'
                      ? 'Добавление...'
                      : 'Назначить выходной'}
                  </button>
                  {dayOffError && (
                    <div className="inline-error" role="alert">
                      {dayOffError}
                    </div>
                  )}
                </form>
              )}

              <div className="days-off-list-wrap">
                <h3 className="section-label">Предстоящие отгулы</h3>
                {loading ? (
                  <div className="empty-state">Загрузка данных...</div>
                ) : daysOff.length === 0 ? (
                  <div className="empty-state">
                    Предстоящие отгулы не назначены
                  </div>
                ) : (
                  <ul className="days-off-list">
                    {daysOff.map((item) => (
                      <li key={item.id} className="day-off-item">
                        <div>
                          <div className="day-off-date">{formatDateLabel(item.date)}</div>
                          <div className="day-off-iso">{item.date}</div>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-danger-ghost"
                            onClick={() => handleDeleteDayOff(item.id)}
                            disabled={submittingKey === `del-day-off-${item.id}`}
                          >
                            Удалить
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </aside>
          </main>
        </>
      )}
      <footer className="queuex-footer"><span>QueueX · Tashkent</span><a href="https://t.me/Callm7" target="_blank" rel="noreferrer">✈ Telegram @Callm7</a><a href="tel:+998712007700">Ресепшен +998 71 200-77-00</a><small>Вопросы по записи, переносу смены или праздничным дням — пишите в Telegram: <b>@Callm7</b>.</small></footer>
    </div>
  );
}
