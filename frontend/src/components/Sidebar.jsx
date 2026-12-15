import { Link, NavLink } from 'react-router';
import Avatar from './Avatar';

const workspaceLinks = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/my-tasks', label: 'My Tasks', icon: 'checklist' },
  { to: '/projects', label: 'Projects', icon: 'folder_open' },
];

/**
 * Responsive navigation chrome matching Stitch's Sprout Sidebar:
 * - Desktop (lg+): 248px sidebar with brand mark, workspace nav, category shortcuts, and profile footer
 * - Tablet (md): 72px compact icon rail
 */
export default function Sidebar({
  user,
  logoutButton,
  openCount,
  projectCount,
  categories = [],
  selectedCategory,
  onSelectCategory,
}) {
  const counts = { '/dashboard': openCount, '/projects': projectCount };
  return (
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex md:w-[72px] lg:w-[248px] shrink-0 flex-col justify-between min-h-screen bg-surface-container-lowest border-r border-outline-variant p-md lg:p-lg"
      >
        <div className="flex flex-col gap-xl">
          {/* Brand Mark */}
          <Link
            to="/dashboard"
            aria-label="Sprout dashboard"
            className="flex items-center gap-sm px-xs py-xs rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="w-[36px] h-[36px] rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                eco
              </span>
            </span>
            <span className="hidden lg:inline font-headline text-title-lg text-on-surface">
              Sprout
            </span>
          </Link>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-lg" aria-label="Workspace">
            <div className="flex flex-col gap-xs">
              {workspaceLinks.map(({ to, label, icon }) => (
              <NavLink key={to} to={to} title={label}
                className={({ isActive }) =>
                  `flex items-center justify-center lg:justify-between min-h-[44px] px-sm lg:px-md rounded-md font-label text-label-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change ${
                    isActive
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                  }`
                }
              >
                <span className="flex items-center gap-sm">
                  <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
                    {icon}
                  </span>
                  <span className="sr-only lg:not-sr-only">{label}</span>
                </span>
                {counts[to] != null && <span className="hidden lg:inline-flex items-center justify-center min-w-[24px] h-[24px] px-sm rounded-full bg-surface-container-lowest text-on-primary-container font-label text-label-md tabular-nums">
                  {counts[to]}
                </span>}
              </NavLink>
              ))}
            </div>

            {/* Category Shortcuts */}
            {categories.length > 0 && <div className="hidden lg:flex flex-col gap-xs">
              <span className="px-md font-label text-label-md text-on-surface-variant">
                Categories
              </span>
              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => onSelectCategory?.(cat.name)}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-between min-h-[44px] px-md rounded-md font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isSelected
                        ? 'bg-primary-container/60 text-on-primary-container'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    <span className="flex items-center gap-sm">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {cat.icon}
                      </span>
                      <span>{cat.name}</span>
                    </span>
                    <span className="font-label text-label-md tabular-nums px-sm py-xs rounded-full bg-surface-container-low text-on-surface-variant">
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>}
          </nav>
        </div>

        {/* User Profile Footer with Logout */}
        <div className="pt-md border-t border-outline-variant flex flex-col gap-sm">
          <div className="flex items-center justify-center lg:justify-between gap-sm">
            <div className="flex items-center gap-sm min-w-0">
              <Avatar name={user.name} />
              <div className="hidden lg:flex flex-col min-w-0">
                <span className="font-label text-label-lg text-on-surface truncate">
                  {user.name}
                </span>
                <span className="font-label text-label-md text-on-surface-variant truncate">
                  {user.email}
                </span>
              </div>
            </div>
          </div>

          {logoutButton}
        </div>
      </aside>
  );
}

export function MobileNav({ activeView = 'all', onSelectView }) {
  return (
      <nav
        aria-label="Mobile navigation"
        className="md:hidden order-last shrink-0 bg-surface-container-lowest border-t border-outline-variant px-md pt-xs pb-[max(4px,env(safe-area-inset-bottom))] flex items-center justify-around"
      >
        {workspaceLinks.map(({ to, label, icon }) => (
          <NavLink key={to} to={to}
            className={({ isActive }) => `flex flex-col items-center justify-center min-w-[44px] min-h-[44px] font-label text-label-md ${
              isActive ? 'text-primary' : 'text-on-surface-variant'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">{icon}</span>
            <span>{label}</span>
          </NavLink>
        ))}

        {onSelectView && <>
        <button
          type="button"
          onClick={() => onSelectView?.('today')}
          aria-pressed={activeView === 'today'}
          className={`flex flex-col items-center justify-center min-w-[44px] min-h-[44px] font-label text-label-md ${
            activeView === 'today' ? 'text-primary' : 'text-on-surface-variant'
          }`}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            today
          </span>
          <span>Today</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView?.('ai-planner')}
          className="flex flex-col items-center justify-center min-w-[44px] min-h-[44px] text-on-surface-variant font-label text-label-md"
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            auto_awesome
          </span>
          <span>AI Planner</span>
        </button>
        </>}
      </nav>
  );
}
