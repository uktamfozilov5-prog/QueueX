const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'queuex_token';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token && !options.skipAuth) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && !options.skipUnauthorizedCallback && unauthorizedHandler) {
      unauthorizedHandler(data.error || 'Сессия истекла. Войдите снова.');
    }
    const error = new Error(data.error || `Ошибка запроса (${response.status})`);
    error.status = response.status;
    error.details = data.details;
    throw error;
  }

  return data;
}

export function registerUser(payload) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
    skipUnauthorizedCallback: true,
  });
}

export function loginUser(payload) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
    skipAuth: true,
    skipUnauthorizedCallback: true,
  });
}

export function loginAdmin(adminPassword) {
  return request('/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify({ adminPassword }),
    skipAuth: true,
    skipUnauthorizedCallback: true,
  });
}

export function fetchCurrentUser() {
  return request('/auth/me', {
    skipUnauthorizedCallback: true,
  });
}

export function fetchStaff() {
  return request('/staff');
}

export function fetchCalendar(month) {
  return request(`/calendar?month=${encodeURIComponent(month)}`);
}

export function fetchBookingAvailability(date) {
  return request(`/bookings/availability?date=${encodeURIComponent(date)}`);
}

export function fetchBookings(date) {
  return request(`/bookings?date=${encodeURIComponent(date)}`);
}

export function createBooking(payload) {
  return request('/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function cancelBooking(id) {
  return request(`/bookings/${id}`, {
    method: 'DELETE',
  });
}

export function fetchHolidays() {
  return request('/holidays');
}

export function createHoliday(payload) {
  return request('/holidays', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteHoliday(id) {
  return request(`/holidays/${id}`, {
    method: 'DELETE',
  });
}

export function fetchStaffSchedule(staffId) {
  return request(`/staff/${staffId}/schedule`);
}

export function createWorkingHour(staffId, payload) {
  return request(`/staff/${staffId}/working-hours`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteWorkingHour(id) {
  return request(`/working-hours/${id}`, {
    method: 'DELETE',
  });
}

export function createDayOff(staffId, date) {
  return request(`/staff/${staffId}/days-off`, {
    method: 'POST',
    body: JSON.stringify({ date }),
  });
}

export function deleteDayOff(id) {
  return request(`/days-off/${id}`, {
    method: 'DELETE',
  });
}
