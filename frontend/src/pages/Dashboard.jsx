import { useEffect, useState } from 'react';
import Sidebar from '../components/Sidebar';
import StatCard from '../components/StatCard';
import TaskItem from '../components/TaskItem';
import TaskModal from '../components/TaskModal';
import TaskDetailsPanel from '../components/TaskDetailsPanel';
import TaskLoader from '../components/TaskLoader';
import { categories, taskQuery, listTasks, getStats, saveTask, deleteTask, toggleStep, suggest, deadlineInfo } from '../dashboard';
import { logout } from '../auth';

const defaults = { status: 'all', priority: 'all', category: 'all', view: 'all', search: '', page: 1, sort: 'dueDate' };
const RING_CIRCUMFERENCE = 201.06;

export default function Dashboard({ user, onLoggedOut }) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const names = user.name.trim().split(/\s+/);
  const initials = names.slice(0, 2).map(part => [...part][0]).join('').toUpperCase();
  const [filters, setFilters] = useState(defaults);
  const { status: filterStatus, priority: filterPriority, category: filterCategory, view: activeTab, sort: sortBy, page } = filters;
  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeStatFilter = activeTab === 'overdue' ? 'overdue' : filterStatus;
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [showAiCard, setShowAiCard] = useState(true);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [expanded, setExpanded] = useState({});
  const [modal, setModal] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const query = taskQuery(filters, timezone);

  function change(patch) {
    setOpenMenuId(null);
    setFilters(previous => ({ ...previous, page: 1, ...patch }));
  }

  useEffect(() => {
    if (searchQuery.trim() === filters.search) return;
    const timer = setTimeout(() => change({ search: searchQuery.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchQuery, filters.search]);

  useEffect(() => {
    let current = true;
    setError('');
    // Skip effects cleaned up immediately by StrictMode before starting either request.
    Promise.resolve().then(() => current ? Promise.all([listTasks(query), getStats(timezone)]) : [])
    .then(([list, summary]) => {
      if (!current) return;
      const { tasks, pagination } = list;
      const { stats } = summary;
      if (!Array.isArray(tasks) || !pagination || !stats?.categoryCounts) throw new Error('Unable to read tasks.');
      const last = Math.max(1, pagination.totalPages);
      if (page > last) return change({ page: last });
      setResult({ tasks, pagination, stats, query, revision });
    }).catch(err => {
      if (!current) return;
      if (err.status === 401) onLoggedOut();
      else setError(err.message);
    });
    return () => { current = false; };
  }, [query, timezone, revision, page, onLoggedOut]);

  const loading = result?.query !== query || result?.revision !== revision;
  const tasks = loading || error ? [] : result.tasks;
  const stats = result?.stats;
  const metrics = {
    ...stats,
    openCount: stats ? stats.total - stats.completed : '—',
    pct: stats?.completionPercentage ?? '—',
    dashOffset: RING_CIRCUMFERENCE * (1 - (stats?.completionPercentage ?? 0) / 100),
  };
  const sidebarCategories = categories.map(cat => ({ ...cat, count: stats?.categoryCounts[cat.name] ?? '—' }));

  const hasAdvancedFilter =
    filterStatus !== 'all' || filterPriority !== 'all' || filterCategory !== 'all';

  const overdueTask = tasks.find(task => !task.steps?.length && deadlineInfo(task).overdue);
  const activeItems = filterStatus === 'done' ? tasks : tasks.filter(t => t.status !== 'done');
  const completedItems = filterStatus === 'done' ? [] : tasks.filter(t => t.status === 'done');

  function refresh() {
    setRevision(n => n + 1);
  }

  async function authenticated(promise) {
    try { return await promise; }
    catch (err) {
      if (err.status === 401) onLoggedOut();
      throw err;
    }
  }

  async function mutate(task, payload) {
    setOpenMenuId(null);
    if (!payload && !modal?.details && !window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
    setSaving(true);
    try {
      const data = await authenticated(payload ? saveTask(task, payload) : deleteTask(task));
      if (modal?.details && payload) {
        setModal({ ...modal, task: data.task });
        setResult(prev => ({ ...prev, tasks: prev.tasks.map(row => row.id === task.id ? data.task : row) }));
        return;
      }
      setModal(null);
      refresh();
    } catch (err) {
      if (modal) throw err;
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function renderTask(task) {
    const { id } = task;
    return <TaskItem key={id} task={task} expanded={!!expanded[id]} isMenuOpen={openMenuId === id}
      onToggleTask={() => mutate(task, { status: task.status === 'done' ? 'in_progress' : 'done' })}
      onToggleExpand={() => setExpanded(prev => ({ ...prev, [id]: !prev[id] }))}
      onToggleStep={index => mutate(task, toggleStep(task, index))}
      onToggleMenu={() => setOpenMenuId(prev => prev === id ? null : id)}
      onCloseMenu={() => setOpenMenuId(null)} onViewDetails={() => setModal({ task, details: true })}
      onEditTask={() => setModal({ task })}
      onDeleteTask={() => mutate(task, null)} />;
  }

  function handleStatClick(filterKey) {
    const key = activeStatFilter === filterKey ? 'all' : filterKey;
    change(key === 'overdue' ? { view: key, status: 'all' } : { view: 'all', status: key });
  }

  function handleSidebarCategory(categoryName) {
    change({ category: filterCategory === categoryName ? 'all' : categoryName });
  }

  function handleMobileNavSelect(view) {
    if (view === 'ai-planner') {
      if (!saving) setModal({ task: overdueTask ?? null });
      return;
    }
    change({ view, status: 'all' });
  }

  function handleClearFilters() {
    setSearchQuery('');
    change({ ...defaults, sort: sortBy });
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await authenticated(logout());
      onLoggedOut();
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
    <div className="min-h-screen flex flex-col md:flex-row">
      <Sidebar
        user={{ ...user, initials }}
        logoutButton={logoutButton}
        openCount={metrics.openCount}
        categories={sidebarCategories}
        selectedCategory={filterCategory}
        onSelectCategory={handleSidebarCategory}
        activeView={activeTab}
        onSelectView={handleMobileNavSelect}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-2xl md:pb-xl">
        <div className="max-w-6xl mx-auto px-md md:px-lg lg:px-xl py-lg lg:py-xl flex flex-col gap-lg">
          {/* Mobile Header */}
          <div className="flex md:hidden items-center justify-between gap-md">
            <div className="flex items-center gap-sm">
              <span className="w-[36px] h-[36px] rounded-md bg-primary text-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  eco
                </span>
              </span>
              <span className="font-headline text-title-lg text-on-surface">Sprout</span>
            </div>
            <div className="flex items-center gap-sm">
              <span className="w-[36px] h-[36px] rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-label text-label-md" title={user.name}>
                {initials}
              </span>
              {logoutButton}
            </div>
          </div>
          {logoutError && (
            <div role="alert" className="fixed bottom-[80px] right-md left-md z-40 mx-auto max-w-md rounded-md p-md bg-priority-high-container text-on-priority-high-container">
              Could not log out. {logoutError}{' '}
              <button className="underline" onClick={() => setLogoutError('')}>Dismiss</button>
            </div>
          )}

          {/* Greeting + Progress Ring + Primary CTA */}
          <header className="bg-surface-container-lowest border border-outline-variant rounded-md p-lg shadow-[0_4px_16px_-2px_rgba(20,33,26,0.06)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-lg">
            <div className="flex items-center gap-lg">
              {/* Progress Ring */}
              <div
                className="relative w-[76px] h-[76px] shrink-0 flex items-center justify-center"
                role="img"
                aria-label={`Task completion progress: ${metrics.pct}%`}
              >
                <svg className="w-[76px] h-[76px] -rotate-90" viewBox="0 0 76 76" aria-hidden="true">
                  <circle
                    cx="38"
                    cy="38"
                    r="32"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-surface-container"
                  />
                  <circle
                    cx="38"
                    cy="38"
                    r="32"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={metrics.dashOffset}
                    className="text-primary transition-[stroke-dashoffset] duration-progress-update ease-progress-update"
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  />
                </svg>
                <span className="absolute font-headline text-title-md text-on-surface tabular-nums">
                  {metrics.pct}%
                </span>
              </div>

              {/* Greeting & Encouraging Message */}
              <div className="flex flex-col gap-xs min-w-0">
                <h1 className="font-headline text-headline-lg text-on-surface text-balance break-words">
                  Hello, {names[0]}
                </h1>
                <p className="font-body text-body-lg text-on-surface-variant text-pretty">
                  {metrics.openCount} open {metrics.openCount === 1 ? 'task' : 'tasks'},{' '}
                  {metrics.completed ?? '—'} completed
                </p>
              </div>
            </div>

            {/* Primary Action */}
            <div className="flex items-center gap-sm shrink-0">
              <button
                type="button"
                disabled={saving} onClick={() => setModal({ task: null })}
                className="hidden md:inline-flex items-center justify-center gap-sm min-h-[44px] px-lg py-sm rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  add
                </span>
                <span>Add task</span>
              </button>
            </div>
          </header>

          {/* 4 Clickable Stat Cards */}
          <section
            aria-label="Task summary metrics"
            className="grid grid-cols-2 lg:grid-cols-4 gap-md items-stretch"
          >
            <StatCard
              label="Total"
              value={metrics.total ?? '—'}
              icon="list_alt"
              selected={activeStatFilter === 'all'}
              onClick={() => handleStatClick('all')}
            />
            <StatCard
              label="In Progress"
              value={metrics.inProgress ?? '—'}
              icon="pending_actions"
              iconClassName="text-primary"
              selected={activeStatFilter === 'in_progress'}
              onClick={() => handleStatClick('in_progress')}
            />
            <StatCard
              label="Completed"
              value={metrics.completed ?? '—'}
              icon="check_circle"
              iconClassName="text-success"
              selected={activeStatFilter === 'done'}
              onClick={() => handleStatClick('done')}
            />
            <StatCard
              label="Overdue"
              value={metrics.overdue ?? '—'}
              icon="schedule"
              iconClassName="text-priority-high"
              valueClassName="text-priority-high"
              hoverClassName="hover:border-priority-high/60 hover:bg-priority-high-container/30"
              selected={activeStatFilter === 'overdue'}
              onClick={() => handleStatClick('overdue')}
            />
          </section>

          {/* AI Suggestion Card */}
          {showAiCard && overdueTask && (
            <section
              aria-label="AI suggestion"
              className="bg-primary-container/50 border border-outline-variant rounded-md p-md lg:p-lg flex flex-col md:flex-row md:items-center justify-between gap-md"
            >
              <div className="flex items-start md:items-center gap-md">
                <span className="w-[40px] h-[40px] rounded-md bg-primary-container text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    auto_awesome
                  </span>
                </span>
                <p className="font-body text-body-md text-on-surface text-pretty">
                  <strong className="font-semibold break-all">{overdueTask.title}</strong> is
                  overdue. Want to break it into smaller steps?
                </p>
              </div>
              <div className="flex items-center gap-sm shrink-0">
                <button
                  type="button"
                  disabled={saving} onClick={() => setModal({ task: overdueTask, details: true, initialBreakdown: true })}
                  className="inline-flex items-center justify-center gap-xs min-h-[44px] px-md py-sm rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    checklist
                  </span>
                  <span>Break into steps</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAiCard(false)}
                  className="inline-flex items-center justify-center min-h-[44px] px-md py-sm rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface-variant font-label text-label-lg hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change"
                >
                  Dismiss
                </button>
              </div>
            </section>
          )}

          {/* Search, Filters & Sort */}
          <section
            aria-label="Task controls"
            className="bg-surface-container-lowest border border-outline-variant rounded-md p-md shadow-[0_2px_8px_-2px_rgba(20,33,26,0.04)] flex flex-col gap-md"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-md">
              {/* Search Input */}
              <label className="flex-1 relative flex items-center">
                <span className="sr-only">Search tasks</span>
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[20px] text-on-surface-variant absolute left-md pointer-events-none"
                >
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by title or description…"
                  className="w-full min-h-[44px] pl-2xl pr-md py-sm rounded-md bg-surface border border-outline-variant text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                />
              </label>

              {/* Filters Toggle + Sort */}
              <div className="flex items-center gap-sm shrink-0">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((prev) => !prev)}
                  aria-expanded={filtersOpen}
                  aria-controls="advanced-filters-panel"
                  className="inline-flex items-center justify-center gap-sm min-h-[44px] px-md py-sm rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    tune
                  </span>
                  <span>Filters</span>
                  {hasAdvancedFilter && (
                    <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                  )}
                </button>

                <label className="flex items-center gap-sm">
                  <span className="sr-only">Sort tasks</span>
                  <select
                    aria-label="Sort tasks"
                    value={sortBy}
                    onChange={(e) => change({ sort: e.target.value })}
                    className="min-h-[44px] pl-md pr-xl py-sm rounded-md bg-surface-container-lowest border border-outline-variant font-label text-label-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-colors duration-state-change ease-state-change"
                  >
                    <option value="dueDate">Sort: Deadline</option>
                    <option value="createdAt">Sort: Newest</option>
                    <option value="priority">Sort: Priority</option>
                    <option value="title">Sort: Title</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Tucked-away Filters Panel */}
            {filtersOpen && (
              <div
                id="advanced-filters-panel"
                className="pt-md border-t border-outline-variant grid grid-cols-1 md:grid-cols-3 gap-md"
              >
                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-md text-on-surface-variant">Status</span>
                  <select
                    value={filterStatus}
                    onChange={(e) => change({ status: e.target.value })}
                    className="min-h-[44px] px-md py-sm rounded-md bg-surface border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  >
                    <option value="all">All statuses</option>
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </label>

                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-md text-on-surface-variant">Priority</span>
                  <select
                    value={filterPriority}
                    onChange={(e) => change({ priority: e.target.value })}
                    className="min-h-[44px] px-md py-sm rounded-md bg-surface border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  >
                    <option value="all">All priorities</option>
                    <option value="high">High priority</option>
                    <option value="medium">Medium priority</option>
                    <option value="low">Low priority</option>
                  </select>
                </label>

                <label className="flex flex-col gap-xs">
                  <span className="font-label text-label-md text-on-surface-variant">Category</span>
                  <select
                    value={filterCategory}
                    onChange={(e) => change({ category: e.target.value })}
                    className="min-h-[44px] px-md py-sm rounded-md bg-surface border border-outline-variant text-body-md text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  >
                    <option value="all">All categories</option>
                    {categories.map((cat) => (
                      <option key={cat.name} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </section>

          {/* Task List Section with Tabs */}
          <section aria-label="Tasks" className="flex flex-col gap-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md">
              <div
                role="tablist"
                aria-label="Task views"
                className="inline-flex items-center gap-xs p-xs rounded-md bg-surface-container-low border border-outline-variant self-start overflow-x-auto max-w-full"
              >
                {[
                  { key: 'all', label: 'All' },
                  { key: 'today', label: 'Today' },
                  { key: 'upcoming', label: 'Upcoming' },
                  { key: 'overdue', label: 'Overdue' },
                ].map((tab) => {
                  const isSel = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isSel}
                      onClick={() => change({ view: tab.key })}
                      className={`min-h-[36px] px-md py-xs rounded-sm font-label text-label-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isSel
                          ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                {!loading && !error && `${result.pagination.total} matching tasks`}
              </span>
            </div>

            {/* Active Tasks or Empty State */}
            {error ? (
              <div role="alert" className="rounded-md bg-priority-high-container p-md">
                {error} <button className="underline" onClick={refresh}>Retry loading tasks</button>
              </div>
            ) : loading ? <TaskLoader>Loading tasks…</TaskLoader> : !tasks.length ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-2xl shadow-[0_4px_16px_-2px_rgba(20,33,26,0.06)] flex flex-col items-center text-center gap-md">
                <div className="w-[56px] h-[56px] rounded-full bg-primary-container text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                    potted_plant
                  </span>
                </div>
                <div className="flex flex-col gap-xs max-w-sm">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    {metrics.total ? 'No tasks match this view' : 'No tasks yet'}
                  </h3>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Clear your filters or plant a new task to get started.
                  </p>
                </div>
                <div className="flex items-center gap-sm">
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="inline-flex items-center justify-center min-h-[44px] px-lg py-sm rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    Clear filters
                  </button>
                  <button
                    type="button"
                    disabled={saving} onClick={() => setModal({ task: null })}
                    className="inline-flex items-center justify-center gap-sm min-h-[44px] px-lg py-sm rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      add
                    </span>
                    <span>{metrics.total ? 'Add task' : 'Add your first task'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <fieldset disabled={saving} className="flex flex-col gap-md min-w-0 disabled:opacity-60">
                <div className="flex flex-col gap-sm">
                  {activeItems.map(renderTask)}
                </div>

                {/* Collapsible Completed Section */}
                {completedItems.length > 0 && (
                  <div className="flex flex-col gap-sm pt-sm">
                    <button
                      type="button"
                      onClick={() => setCompletedExpanded((prev) => !prev)}
                      aria-expanded={completedExpanded}
                      aria-controls="completed-task-list"
                      className="flex items-center justify-between min-h-[44px] px-md py-sm rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change"
                    >
                      <span className="flex items-center gap-sm">
                        <span
                          className="material-symbols-outlined text-[20px] text-on-surface-variant transition-transform duration-state-change"
                          aria-hidden="true"
                        >
                          {completedExpanded ? 'expand_more' : 'chevron_right'}
                        </span>
                        <span>Completed</span>
                        <span className="px-sm py-xs rounded-full bg-surface-container-lowest text-on-surface-variant font-label text-label-md tabular-nums">
                          {completedItems.length}
                        </span>
                      </span>
                      <span className="font-label text-label-md text-on-surface-variant">
                        {completedExpanded ? 'Click to hide' : 'Click to show'}
                      </span>
                    </button>

                    {completedExpanded && (
                      <div id="completed-task-list" className="flex flex-col gap-sm">
                        {completedItems.map(renderTask)}
                      </div>
                    )}
                  </div>
                )}
                {result.pagination.totalPages > 1 && (
                  <nav aria-label="Task pages" className="flex items-center justify-center gap-md">
                    <button className="p-sm text-primary disabled:opacity-50" disabled={page === 1} onClick={() => change({ page: page - 1 })}>Previous</button>
                    Page {page} of {result.pagination.totalPages}
                    <button className="p-sm text-primary disabled:opacity-50" disabled={page >= result.pagination.totalPages} onClick={() => change({ page: page + 1 })}>Next</button>
                  </nav>
                )}
              </fieldset>
            )}
          </section>
        </div>
      </main>

      {/* Mobile Floating Add Button */}
      <button
        type="button"
        aria-label="Add task"
        disabled={saving} onClick={() => setModal({ task: null })}
        className="md:hidden fixed right-md bottom-[72px] z-30 w-[56px] h-[56px] rounded-full bg-primary text-on-primary shadow-lg flex items-center justify-center hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
          add
        </span>
      </button>

      {modal?.details ? (
        <TaskDetailsPanel task={modal.task} initialBreakdown={modal.initialBreakdown} saving={saving}
          onEdit={() => setModal({ task: modal.task })} onClose={() => setModal(null)}
          onSave={payload => mutate(modal.task, payload)}
          suggest={() => authenticated(suggest('breakdown', modal.task))} />
      ) : modal && (
        <TaskModal task={modal.task}
          onClose={() => setModal(null)} onSave={payload => mutate(modal.task, payload)}
          suggest={(kind, input) => authenticated(suggest(kind, input))} />
      )}
    </div>
  );
}
