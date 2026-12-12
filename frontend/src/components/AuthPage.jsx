import { useState } from 'react';
import { loginAdmin, loginUser, registerUser } from '../api/scheduleApi';

export default function AuthPage({ mode, onSwitchMode, onAuthSuccess, onNotify }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const isRegister = mode === 'register';
  const isAdmin = mode === 'admin';

  function handleTabClick(nextMode) {
    setFormError('');
    setShowPassword(false);
    onSwitchMode(nextMode);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    if (isAdmin) {
      if (!adminPassword) {
        setFormError('Введите секретный пароль администратора');
        return;
      }
    } else {
      if (isRegister && !fullName.trim()) {
        setFormError('Введите имя и фамилию');
        return;
      }

      if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setFormError('Введите корректный адрес электронной почты');
        return;
      }

      if (password.length < (isRegister ? 6 : 1)) {
        setFormError(
          isRegister ? 'Пароль должен содержать минимум 6 символов' : 'Введите пароль'
        );
        return;
      }
    }

    setSubmitting(true);

    try {
      let result;
      if (isAdmin) {
        result = await loginAdmin(adminPassword);
      } else if (isRegister) {
        result = await registerUser({
          full_name: fullName.trim(),
          email: email.trim(),
          password,
        });
      } else {
        result = await loginUser({
          email: email.trim(),
          password,
        });
      }

      onNotify({
        type: 'success',
        text: isAdmin
          ? 'Вход администратора выполнен'
          : isRegister
            ? `Добро пожаловать, ${result.user.full_name}!`
            : `С возвращением, ${result.user.full_name}!`,
      });
      onAuthSuccess(result.user, result.token);
    } catch (error) {
      setFormError(error.message);
      onNotify({ type: 'error', text: error.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-stage auth-enter">
      <div className="auth-ambient-glow" />
      <header className="auth-header">
        <div className="netflix-logo">QUEUEX</div>
        <span className="auth-city-tag">TASHKENT · WORK SCHEDULE</span>
      </header>

      <main className="auth-card-wrap">
        <section key={mode} className={`auth-card ${isAdmin ? 'is-admin-mode' : ''}`}>
          <div className="auth-tabs auth-tabs-three" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
              onClick={() => handleTabClick('login')}
            >
              Клиент
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isAdmin}
              className={`auth-tab ${isAdmin ? 'is-active' : ''}`}
              onClick={() => handleTabClick('admin')}
            >
              Админ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              className={`auth-tab ${isRegister ? 'is-active' : ''}`}
              onClick={() => handleTabClick('register')}
            >
              Регистрация
            </button>
          </div>

          <div className="auth-heading">
            {isAdmin && <div className="admin-access-pill">ADMIN ACCESS</div>}
            <h1>
              {isAdmin
                ? 'Вход для администратора'
                : isRegister
                  ? 'Регистрация клиента'
                  : 'Вход для клиента'}
            </h1>
            <p>
              {isAdmin
                ? 'Введите секретный пароль администратора для управления графиком мастеров'
                : isRegister
                  ? 'Создайте аккаунт клиента для просмотра актуального расписания QueueX'
                  : 'Войдите, чтобы просматривать смены и выходные дни мастеров'}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {isAdmin ? (
              <div className="floating-field has-toggle is-admin-field">
                <input
                  id="auth-admin-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder=" "
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <label htmlFor="auth-admin-password">Секретный пароль администратора</label>
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Скрыть' : 'Показать'}
                </button>
              </div>
            ) : (
              <>
                {isRegister && (
                  <div className="floating-field">
                    <input
                      id="auth-fullname"
                      type="text"
                      placeholder=" "
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      autoComplete="name"
                      required
                    />
                    <label htmlFor="auth-fullname">Имя и фамилия</label>
                  </div>
                )}

                <div className="floating-field">
                  <input
                    id="auth-email"
                    type="email"
                    placeholder=" "
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  />
                  <label htmlFor="auth-email">Электронная почта</label>
                </div>

                <div className="floating-field has-toggle">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder=" "
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    required
                  />
                  <label htmlFor="auth-password">Пароль</label>
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? 'Скрыть' : 'Показать'}
                  </button>
                </div>
              </>
            )}

            {formError && (
              <div className="inline-error" role="alert">
                {formError}
              </div>
            )}

            <button
              type="submit"
              className="btn-netflix full-width"
              disabled={submitting}
            >
              {submitting ? (
                <span className="btn-loading">
                  <span className="spinner" />
                  <span>Проверка...</span>
                </span>
              ) : isAdmin ? (
                'Войти как администратор'
              ) : isRegister ? (
                'Создать аккаунт клиента'
              ) : (
                'Войти'
              )}
            </button>
          </form>

          {!isAdmin && (
            <p className="auth-switch-hint">
              {isRegister ? 'Уже есть аккаунт? ' : 'Нет аккаунта клиента? '}
              <button
                type="button"
                className="text-link"
                onClick={() => handleTabClick(isRegister ? 'login' : 'register')}
              >
                {isRegister ? 'Войти' : 'Зарегистрироваться'}
              </button>
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
