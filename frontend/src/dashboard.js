import { request, write } from './services/api.js';

export const defaultFilters = { status: 'all', priority: 'all', category: 'all', view: 'all', search: '', page: 1, sort: 'dueDate' };

export const categories = [
  { name: 'Design', icon: 'palette' },
  { name: 'Product', icon: 'inventory_2' },
  { name: 'Engineering', icon: 'code' },
  { name: 'Personal', icon: 'person' },
];

export function taskQuery({ search, status, priority, category, sort, view, page }, timezone) {
  const params = new URLSearchParams({ timezone, sort, view, page, limit: 20 });
  if (search.trim()) params.set('search', search.trim());
  for (const [key, value] of Object.entries({ status, priority, category })) {
    if (value !== 'all') params.set(key, value);
  }
  return params.toString();
}

export const listTasks = query => request(`tasks?${query}`);
export const getStats = timezone => request(`tasks/stats?${new URLSearchParams({ timezone })}`);
export const saveTask = (task, payload) => task
  ? write(`tasks/${task.id}`, payload, 'PATCH') : write('tasks', payload);
export const deleteTask = task => write(`tasks/${task.id}`, undefined, 'DELETE');
export async function suggest(kind, { title, description }) {
  const data = await write(`ai/${kind}`, { title, description });
  if (kind === 'breakdown' && (!Array.isArray(data?.steps) || !data.steps.length ||
      data.steps.some(step => typeof step?.title !== 'string' || !step.title.trim()))) {
    throw new Error('No usable steps returned.');
  }
  return data;
}

export function checklistPatch(steps) {
  const checked = steps.filter(step => step.done).length;
  return { steps, status: !checked ? 'todo' : checked === steps.length ? 'done' : 'in_progress' };
}

export function acceptStep(steps, title) {
  if (!title.trim()) throw new Error('Enter a step title.');
  return checklistPatch([...steps.map(({ title, done }) => ({ title, done: done ?? false })),
    { title: title.trim(), done: false }]);
}

export function toggleStep(task, index) {
  return checklistPatch(task.steps.map(({ title, done = false }, i) => ({ title, done: i === index ? !done : done })));
}

export function deadlineInfo({ dueDate, status }, now = new Date()) {
  if (!dueDate) return { label: 'No deadline', overdue: false };
  const dayOnly = dueDate.length === 10;
  const date = new Date(dayOnly ? `${dueDate}T23:59:59.999` : dueDate);
  const label = date.toDateString() === now.toDateString() ? 'Today' : date.toLocaleDateString();
  return {
    label: dayOnly ? label : `${label}, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
    overdue: status !== 'done' && date < now,
  };
}
