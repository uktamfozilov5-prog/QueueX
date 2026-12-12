import { useCallback, useEffect, useState } from 'react';
import {
  fetchCurrentUser,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from './api/scheduleApi';
import AuthPage from './components/AuthPage';
import ScheduleEditor from './components/ScheduleEditor';

function resolveAuthMode(pathname) {
  if (pathname === '/register') return 'register';
  if (pathname === '/admin') return 'admin';
  return 'login';
}

function pathForMode(mode) {
  if (mode === 'register') return '/register';
  if (mode === 'admin') return '/admin';
  return '/login';
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(getStoredToken()));
  const [authMode, setAuthMode] = useState(() => resolveAuthMode(window.location.pathname));
  const [toast, setToast] = useState(null);
  const [logoutTransition, setLogoutTransition] = useState(false);

  const showToast = useCallback((nextToast) => {
    setToast({ id: Date.now(), ...nextToast });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => {
      setToast(null);
    }, 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const navigatePath = useCallback((path) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
  }, []);

  const handleUnauthorized = useCallback(
    (message) => {
      setStoredToken(null);
      setUser(null);
      setAuthMode('login');
      navigatePath('/login');
      if (message) {
        showToast({ type: 'error', text: message });
      }
    },
    [navigatePath, showToast]
  );

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    return () => setUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  useEffect(() => {
    function handlePopState() {
      if (!user) {
        setAuthMode(resolveAuthMode(window.location.pathname));
      }
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      if (!['/login', '/register', '/admin'].includes(window.location.pathname)) {
        navigatePath('/login');
      }
      setCheckingAuth(false);
      return;
    }

    let active = true;
    fetchCurrentUser()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        if (['/login', '/register', '/admin'].includes(window.location.pathname)) {
          navigatePath('/');
        }
      })
      .catch(() => {
        if (!active) return;
        setStoredToken(null);
        setUser(null);
        navigatePath('/login');
      })
      .finally(() => {
        if (active) {
          setCheckingAuth(false);
        }
      });

    return () => {
      active = false;
    };
  }, [navigatePath]);

  function handleSwitchMode(nextMode) {
    setAuthMode(nextMode);
    navigatePath(pathForMode(nextMode));
  }

  function handleAuthSuccess(authenticatedUser, token) {
    setStoredToken(token);
    setUser(authenticatedUser);
    navigatePath('/');
  }

  function handleLogout() {
    setLogoutTransition(true);
    window.setTimeout(() => {
      setStoredToken(null);
      setUser(null);
      setAuthMode('login');
      navigatePath('/login');
      setLogoutTransition(false);
      showToast({ type: 'success', text: 'Вы вышли из аккаунта' });
    }, 420);
  }
  return (
    <>
      {toast && (
        <div
          key={toast.id}
          className={`toast-notification ${toast.type === 'error' ? 'is-error' : 'is-success'}`}
          role="status"
        >
          <span className="toast-dot" />
          <span className="toast-text">{toast.text}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="Р—Р°РєСЂС‹С‚СЊ"
          >
            Г—
          </button>
        </div>
      )}

      {checkingAuth ? (
        <div className="splash-screen">
          <div className="netflix-logo is-large">QUEUEX</div>
          <div className="splash-spinner" />
        </div>
      ) : user ? (
        <div className={logoutTransition ? 'logout-transition' : ''}><ScheduleEditor user={user} onLogout={handleLogout} onNotify={showToast} /></div>
      ) : (
        <AuthPage
          mode={authMode}
          onSwitchMode={handleSwitchMode}
          onAuthSuccess={handleAuthSuccess}
          onNotify={showToast}
        />
      )}
    </>
  );
}

