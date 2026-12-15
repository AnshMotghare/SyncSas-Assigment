import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import * as auth from '../auth';
import { onSessionExpired } from '../services/api';

const AuthContext = createContext(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth requires AuthProvider');
  return value;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const loading = user === undefined && !error;

  useEffect(() => {
    if (!loading) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      auth.restoreSession().then(
        profile => { if (active) setUser(profile); },
        err => { if (active) setError(err.message); }
      );
    });
    return () => { active = false; };
  }, [loading]);

  useLayoutEffect(() => {
    if (user) return onSessionExpired(() => setUser(null));
  }, [user]);

  async function signIn(credentials) {
    setPending(true);
    try {
      setUser(await auth.signIn(credentials));
    } finally {
      setPending(false);
    }
  }

  async function logout() {
    await auth.logout();
    setUser(current => current === user ? null : current);
  }

  const value = { user, loading, error, retry: () => setError(''), pending, signIn, logout };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
