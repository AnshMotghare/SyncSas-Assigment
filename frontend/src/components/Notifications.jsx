import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { request } from '../services/api';
import { notifications } from '../notifications';
import { dayKey, formatDay } from '../calendar';
import './notifications.css';

const labels = { assigned: 'Assigned to you', soon: 'Due within 24 hours', overdue: 'Overdue' };
const icons = { assigned: 'assignment_ind', soon: 'schedule', overdue: 'warning' };

function Message({ item }) {
  const { task, kind } = item;
  return <>
    <span className={'material-symbols-outlined notice-icon ' + kind} aria-hidden="true">{icons[kind]}</span>
    <span className="min-w-0">
      <strong>{labels[kind]}</strong>
      <span className="notice-title">{task.title}</span>
      <small>{task.status === 'done' ? 'Completed' : task.dueDate
        ? 'Due ' + (task.dueDate.length === 10 ? formatDay(task.dueDate) : new Date(task.dueDate).toLocaleString())
        : 'Assigned ' + formatDay(dayKey(task.assignedAt))}</small>
    </span>
  </>;
}

function readHistory(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}

export function useNotifications(userId) {
  const key = 'sprout:notifications:' + userId;
  const history = useRef(null);
  if (!history.current) history.current = readHistory(key);
  const panel = useRef(null);
  const [items, setItems] = useState([]);
  const [popup, setPopup] = useState(null);
  const [state, setState] = useState('loading');

  function save(entries) {
    history.current = entries;
    try { localStorage.setItem(key, JSON.stringify(entries)); } catch { /* Session-only if storage is blocked. */ }
  }

  useEffect(() => {
    let active = true;
    let controller;
    async function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const current = controller = new AbortController();
      try {
        const { tasks } = await request('tasks/notifications', { signal: current.signal });
        if (!active || current.signal.aborted) return;
        const list = notifications(tasks, history.current);
        const fresh = list.filter(item => item.fresh);
        save(Object.fromEntries(list.map(item => [item.id, item.read ? 'read' : 'seen'])));
        setItems(list);
        setState('ready');
        setPopup(old => fresh.length && !panel.current?.matches(':popover-open')
          ? { item:fresh[0], more:fresh.length-1 }
          : list.some(i => i.id === old?.item.id && i.task.status !== 'done' && !i.read) ? old : null);
      } catch {
        if (active && !current.signal.aborted) setState('error');
      }
    }
    function sync(event) {
      if (event.key !== key) return;
      history.current = readHistory(key);
      setItems(old => old.map(item => ({...item, read:history.current[item.id] === 'read'})));
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('storage', sync);
    window.addEventListener('sprout:tasks-changed', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener('storage', sync);
      window.removeEventListener('sprout:tasks-changed', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [key]);

  useEffect(() => {
    if (!popup) return;
    const timer = setTimeout(() => setPopup(null), 6000);
    return () => clearTimeout(timer);
  }, [popup]);

  function mark(id) {
    const updated = items.map(item => !id || id === item.id ? {...item, read:true} : item);
    setItems(updated);
    save(Object.fromEntries(updated.map(item => [item.id, item.read ? 'read' : 'seen'])));
  }
  const count = items.filter(item => !item.read).length;
  const bell = <button className="notice-bell" aria-label={'Notifications, ' + count + ' unread'}
    popoverTarget="notice-inbox" onClick={() => setPopup(null)}>
    <span className="material-symbols-outlined" aria-hidden="true">notifications</span>
    <span className="hidden lg:inline">Notifications</span>
    {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
  </button>;
  const alerts = <>
    <section ref={panel} popover="auto" id="notice-inbox" aria-label="Notification inbox">
      <header><strong>Notifications</strong>
        {count > 0 && <button onClick={() => mark()}>Mark all read</button>}
        <button popoverTarget="notice-inbox" popoverTargetAction="hide" aria-label="Close notifications">✕</button>
      </header>
      {state === 'error' && <p role="alert">Could not refresh notifications. Retrying shortly.</p>}
      {state === 'loading' && <p>Checking for updates…</p>}
      {state === 'ready' && !items.length && <p>You’re all caught up.</p>}
      {items.map(item => <Link key={item.id} className={'notice-row' + (item.read ? '' : ' unread')}
        to={item.task.projectId ? '/projects/' + item.task.projectId + '/tasks' : '/my-tasks'}
        onClick={() => { mark(item.id); panel.current?.hidePopover(); }}>
        <Message item={item} />
      </Link>)}
    </section>
    <div role="status" aria-live="polite">
      {popup && <div className="notice-toast">
        <button className="notice-row" onClick={() => { panel.current.showPopover(); setPopup(null); }}>
          <Message item={popup.item} />
          {popup.more > 0 && <b>+{popup.more}</b>}
        </button>
        <button aria-label="Dismiss notification" onClick={() => setPopup(null)}>✕</button>
      </div>}
    </div>
  </>;
  return { bell, alerts };
}
