import { deadlineInfo } from './dashboard.js';

export function dayKey(value) {
  if (!value) return '';
  if (typeof value === 'string' && value.length === 10) return value;
  const d = new Date(value);
  return [String(d.getFullYear()).padStart(4,'0'), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

export const dateAt = key => new Date(key + 'T12:00:00');
export const formatDay = (key, options = { day:'numeric', month:'short', year:'numeric' }) =>
  dateAt(key).toLocaleDateString('en-GB', options);

export function shift(key, days) {
  const d = dateAt(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

export function monthStart(key, offset = 0) {
  const d = dateAt(key);
  d.setMonth(d.getMonth() + offset, 1);
  return dayKey(d);
}

export const monday = key => shift(key, -(dateAt(key).getDay() + 6) % 7);
export function daysBetween(start, end) {
  const days = [];
  for (let key = start; key <= end; key = shift(key, 1)) days.push(key);
  return days;
}

export const labels = { todo:'To do', in_progress:'In progress', done:'Completed', overdue:'Overdue', upcoming:'Upcoming' };
export function stateOf(task, now) {
  if (task.status === 'done') return 'done';
  if (deadlineInfo(task, now).overdue) return 'overdue';
  if (task.status === 'in_progress') return 'in_progress';
  return task.dueDate ? 'upcoming' : 'todo';
}

export function calendarEvents(tasks, member = '') {
  const result = new Map();
  for (const task of tasks) {
    function add(value, kind, owner = task.owner, by) {
      if (!value || (member && owner !== member)) return;
      const day = dayKey(value);
      if (!result.has(day)) result.set(day, []);
      result.get(day).push({ task, kind, owner, by, at: by ? value : null });
    }
    add(task.dueDate, 'Due');
    add(task.completedAt, 'Completed');
    const assignments = task.assignments || [];
    if (!assignments.length || dayKey(task.createdAt) !== dayKey(assignments[0].at))
      add(task.createdAt, 'Created');
    for (const assignment of assignments) add(assignment.at, 'Assigned', assignment.to, assignment.by);
  }
  return result;
}

export function summarize(tasks, start, end) {
  const within = day => day && day >= start && day <= end;
  const due = tasks.filter(t => within(dayKey(t.dueDate)));
  const completed = due.filter(t => t.status === 'done').length;
  const finishes = new Map();
  const workload = new Map();
  const priority = { high:0, medium:0, low:0 };
  for (const t of tasks) {
    const day = dayKey(t.completedAt);
    if (within(day)) finishes.set(day, (finishes.get(day) || 0) + 1);
  }
  for (const t of due) {
    priority[t.priority]++;
    if (t.status !== 'done') workload.set(t.owner, (workload.get(t.owner) || 0) + 1);
  }
  return { due, completed, finishes, priority, workload: [...workload].sort((a,b) => b[1]-a[1]) };
}
