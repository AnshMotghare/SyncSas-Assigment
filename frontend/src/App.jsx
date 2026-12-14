import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { restoreSession } from './auth';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';

export default function App() {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    restoreSession().then(
      profile => { if (active) setUser(profile); },
      err => { if (active) setError(err.message); }
    );
    return () => { active = false; };
  }, []);

  if (user === undefined) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-md p-lg">
        {error ? <>
          <p role="alert">{error}</p>
          <button className="rounded-md bg-primary text-on-primary px-lg min-h-[44px]" onClick={() => window.location.reload()}>Retry</button>
        </> : <p role="status">Checking your session…</p>}
      </main>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        {user ? (
          <Route path="/dashboard" element={<Dashboard user={user} onLoggedOut={() => setUser(null)} />} />
        ) : <>
          <Route path="/login" element={<AuthPage key="login" onSignedIn={setUser} />} />
          <Route path="/register" element={<AuthPage key="register" register onSignedIn={setUser} />} />
        </>}
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
