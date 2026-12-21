import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, getCachedUser, getToken, setCachedUser, setToken } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Restore from the cached profile straight away, so a reload or a new tab
  // renders as signed-in on the very first paint instead of flashing "Sign in".
  const [user, setUserState] = useState(() => (getToken() ? getCachedUser() : null));
  const [loading, setLoading] = useState(Boolean(getToken()));

  const setUser = useCallback((next) => {
    setUserState(next);
    setCachedUser(next);
  }, []);

  // Restore the session from the stored token on every mount. StrictMode mounts
  // twice in dev, and a hard navigation can remount the provider — both are fine
  // because this only re-reads the same token and refreshes `user`.
  useEffect(() => {
    let alive = true;
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return undefined;
    }
    authApi
      .me()
      .then((data) => {
        if (alive) {
          setUser(data.user);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!alive) return;
        // Only a real auth failure ends the session; a network blip keeps the
        // cached profile so the user isn't logged out by a flaky connection.
        if (err.status === 401 || err.status === 403) {
          setToken('');
          setUser(null);
        }
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Any 401 from the API ends the session.
  useEffect(() => {
    const onUnauthorized = () => {
      setToken('');
      setUser(null);
    };
    window.addEventListener('mv:unauthorized', onUnauthorized);
    return () => window.removeEventListener('mv:unauthorized', onUnauthorized);
  }, []);

  // Another tab signed in or out → mirror it here.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'mv_user') {
        setUserState(e.newValue ? JSON.parse(e.newValue) : null);
        return;
      }
      if (e.key !== 'mv_token') return;
      if (!e.newValue) {
        setUserState(null);
        return;
      }
      authApi
        .me()
        .then((data) => setUser(data.user))
        .catch(() => {});
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setUser]);

  const applySession = useCallback((data) => {
    setToken(data.token);
    setUser(data.user);
    setLoading(false);
  }, []);

  const login = useCallback(
    async (identifier, password) => {
      const data = await authApi.login({ identifier, password });
      applySession(data);
      return data.user;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload) => {
      const data = await authApi.register(payload);
      applySession(data);
      return data.user;
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setToken('');
    setUser(null);
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const data = await authApi.updateMe(payload);
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo(
    () => ({ user, loading: loading && !user, login, register, logout, updateProfile, setUser }),
    [user, loading, login, register, logout, updateProfile, setUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
