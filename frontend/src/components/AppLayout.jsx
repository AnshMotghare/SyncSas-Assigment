import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import Sidebar, { MobileNav } from './Sidebar';
import { useNotifications } from './Notifications';

export default function AppLayout({ activeView, onSelectView, children, ...sidebar }) {
  const { user, logout } = useAuth();
  const { bell, alerts } = useNotifications(user.id);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await logout();
    } catch (err) {
      setLogoutError(err.message);
      setLoggingOut(false);
    }
  }

  const logoutButton = (
    <button type="button" onClick={handleLogout} disabled={loggingOut}
      aria-label={loggingOut ? 'Logging out…' : 'Log out'}
      className="flex items-center justify-center lg:justify-start gap-sm min-h-[44px] px-sm lg:px-md rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-label text-label-lg focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60">
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
      <span className="md:hidden lg:inline">{loggingOut ? 'Logging out…' : 'Log out'}</span>
    </button>
  );

  return (
    <div className="h-dvh md:h-auto md:min-h-screen flex flex-col md:flex-row">
      <Sidebar user={user} logoutButton={logoutButton} bell={bell} {...sidebar} />
      {alerts}
      <main className="flex-1 min-w-0 overflow-y-auto md:overflow-visible md:pb-xl">
        <div className="max-w-6xl mx-auto px-md md:px-lg lg:px-xl py-lg lg:py-xl flex flex-col gap-lg">
          <div className="flex md:hidden items-center justify-between gap-md">
            <div className="flex items-center gap-sm">
              <span className="w-[36px] h-[36px] rounded-md bg-primary text-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">eco</span>
              </span>
              <span className="font-headline text-title-lg text-on-surface">Sprout</span>
            </div>
            <div className="flex items-center gap-sm">
              {bell}
              {logoutButton}
            </div>
          </div>
          {logoutError && (
            <div role="alert" className="fixed bottom-[80px] right-md left-md z-40 mx-auto max-w-md rounded-md p-md bg-priority-high-container text-on-priority-high-container">
              Could not log out. {logoutError}{' '}
              <button className="underline" onClick={() => setLogoutError('')}>Dismiss</button>
            </div>
          )}
          {children}
        </div>
      </main>
      <MobileNav activeView={activeView} onSelectView={onSelectView} />
    </div>
  );
}
