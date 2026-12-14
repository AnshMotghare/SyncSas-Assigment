import { Link, NavLink } from 'react-router-dom';

/**
 * Responsive navigation chrome matching Stitch's Sprout Sidebar:
 * - Desktop (lg+): 248px sidebar with brand mark, workspace nav, category shortcuts, and profile footer
 * - Tablet (md): 72px compact icon rail
 * - Mobile (<md): Fixed bottom navigation bar
 */
export default function Sidebar({
  user,
  logoutButton,
  openCount,
  categories,
  selectedCategory,
  onSelectCategory,
  activeView = 'all',
  onSelectView,
}) {
  return (
    <>
      {/* Desktop & Tablet Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex md:w-[72px] lg:w-[248px] shrink-0 flex-col justify-between min-h-screen bg-surface-container-lowest border-r border-outline-variant p-md lg:p-lg"
      >
        <div className="flex flex-col gap-xl">
          {/* Brand Mark */}
          <Link
            to="/dashboard"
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
              <NavLink
                to="/dashboard"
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
                    dashboard
                  </span>
                  <span className="hidden lg:inline">Dashboard</span>
                </span>
                <span className="hidden lg:inline-flex items-center justify-center min-w-[24px] h-[24px] px-sm rounded-full bg-surface-container-lowest text-on-primary-container font-label text-label-md tabular-nums">
                  {openCount}
                </span>
              </NavLink>
            </div>

            {/* Category Shortcuts */}
            <div className="hidden lg:flex flex-col gap-xs">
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
            </div>
          </nav>
        </div>

        {/* User Profile Footer with Logout */}
        <div className="pt-md border-t border-outline-variant flex flex-col gap-sm">
          <div className="flex items-center justify-center lg:justify-between gap-sm">
            <div className="flex items-center gap-sm min-w-0">
              <div
                className="w-[36px] h-[36px] rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-label text-label-lg shrink-0"
                aria-hidden="true"
              >
                {user.initials}
              </div>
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

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant px-md py-xs flex items-center justify-around"
      >
        <button
          type="button"
          onClick={() => onSelectView?.('all')}
          aria-current={activeView === 'all' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-w-[44px] min-h-[44px] font-label text-label-md ${
            activeView === 'all' ? 'text-primary' : 'text-on-surface-variant'
          }`}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            dashboard
          </span>
          <span>Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView?.('today')}
          aria-current={activeView === 'today' ? 'page' : undefined}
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
      </nav>
    </>
  );
}
