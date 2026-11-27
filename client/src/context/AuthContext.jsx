import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../api/client.js';
import {
  clearSession,
  isRememberMe,
  readStoredUser,
  readToken,
  saveSession,
  updateStoredUser,
} from '../utils/authStorage.js';

const AuthContext = createContext(null);
const VALID_ROLES = ['admin', 'teacher', 'parent'];

function validUser(value) {
  return Boolean(value && VALID_ROLES.includes(value.role));
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(readToken);
  const [user, setUser] = useState(readStoredUser);
  const [loading, setLoading] = useState(() => Boolean(readToken()));

  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get('/auth/me')
      .then((me) => {
        if (cancelled) return;
        if (validUser(me)) {
          setUser(me);
          updateStoredUser(me);
        } else {
          clearSession();
          setToken('');
          setUser(null);
        }
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
        setToken('');
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    const onLoggedOut = () => {
      clearSession();
      setToken('');
      setUser(null);
      setLoading(false);
    };
    const onPasswordRequired = () => {
      setUser((current) => {
        if (!current) return current;
        const next = { ...current, mustChangePassword: true };
        updateStoredUser(next);
        return next;
      });
    };
    window.addEventListener('auth:logged-out', onLoggedOut);
    window.addEventListener('auth:password-change-required', onPasswordRequired);
    return () => {
      window.removeEventListener('auth:logged-out', onLoggedOut);
      window.removeEventListener('auth:password-change-required', onPasswordRequired);
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      rememberMe: isRememberMe(),
      // A cached user alone is not an authenticated session: the token must exist.
      isAuthenticated: Boolean(token && validUser(user)),
      role: VALID_ROLES.includes(user?.role) ? user.role : null,
      login: async (email, password, remember = false) => {
        const data = await api.post('/auth/login', { email: email.trim(), password });
        if (!data?.token || !validUser(data?.user)) {
          throw new Error('Unexpected authentication response');
        }
        saveSession({ token: data.token, user: data.user, remember });
        setToken(data.token);
        setUser(data.user);
        setLoading(false);
        return data.user;
      },
      logout: async () => {
        try {
          // Invalidate the JWT server-side; clear locally even if offline.
          await api.post('/auth/logout', {});
        } catch {
          /* local logout still completes */
        }
        clearSession();
        setToken('');
        setUser(null);
        setLoading(false);
      },
      refreshUser: async () => {
        const me = await api.get('/auth/me');
        if (!validUser(me)) throw new Error('Unexpected authentication response');
        setUser(me);
        updateStoredUser(me);
        return me;
      },
      changePassword: async ({ currentPassword, newPassword }) => {
        const data = await api.post('/auth/change-password', { currentPassword, newPassword });
        if (!data?.token || !validUser(data?.user)) {
          throw new Error('Unexpected password-change response');
        }
        saveSession({ token: data.token, user: data.user, remember: isRememberMe() });
        setToken(data.token);
        setUser(data.user);
        return data.user;
      },
    }),
    [user, token, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
