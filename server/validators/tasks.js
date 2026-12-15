import { sendError } from '../middleware/errors.js';

export const statuses = ['todo', 'in_progress', 'done'];
export const priorities = ['low', 'medium', 'high'];
export const categories = ['Design', 'Product', 'Engineering', 'Personal'];

const datePattern = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;

export function validDueDate(value) {
  if (value === null) return true;
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const day = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(day).toISOString().startsWith(day);
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.isWellFormed();
const title = value => text(value) && value.trim().length > 0;
const step = value => object(value) && title(value.title) &&
  Object.keys(value).every(key => key === 'title' || (key === 'done' && typeof value.done === 'boolean'));

const fields = {
  title, description: text, dueDate: validDueDate,
  status: value => statuses.includes(value),
  priority: value => priorities.includes(value),
  category: value => categories.includes(value),
  steps: value => Array.isArray(value) && value.every(step),
};

const positiveInteger = value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
const queryFields = {
  status: fields.status, priority: fields.priority, category: fields.category,
  search: value => title(value) && !value.includes('\0'),
  page: positiveInteger,
  limit: value => positiveInteger(value) && Number(value) <= 100,
  sort: value => ['dueDate', 'deadline', 'priority', 'createdAt', 'title'].includes(value),
  view: value => ['all', 'today', 'upcoming', 'overdue'].includes(value),
  timezone: value => /^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value),
};

export function parseTaskQuery(query) {
  if (!Object.entries(query).every(([key, value]) => Object.hasOwn(queryFields, key) &&
      typeof value === 'string' && queryFields[key](value))) return null;

  const page = Number(query.page ?? 1);
  const limit = Number(query.limit ?? 20);
  if (!Number.isSafeInteger(page * limit)) return null;
  let timezone;
  try {
    timezone = new Intl.DateTimeFormat('en', { timeZone: query.timezone ?? 'UTC' }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
  return { ...query, page, limit, timezone, view: query.view ?? 'all',
    sort: !query.sort || query.sort === 'deadline' ? 'dueDate' : query.sort };
}

export function validTask(body, method, project = false) {
  return object(body) && Object.keys(body).length > 0 && (method !== 'POST' || Object.hasOwn(body, 'title')) &&
    Object.entries(body).every(([key, value]) => project && key === 'assigneeId'
      ? typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)
      : Object.hasOwn(fields, key) && fields[key](value));
}

export function validateTask(req, res, next) {
  if (!validTask(req.body, req.method)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid task fields.');
  }
  next();
}
