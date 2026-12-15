import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFilters, taskQuery, listTasks, getStats, saveTask, deleteTask, toggleStep, suggest, deadlineInfo, acceptStep } from '../src/dashboard.js';

const ok = data => Response.json({ success: true, data });
const parseUrl = url => new URL(url, 'https://sprout.test');

test('fresh task workspaces request the first unfiltered page by deadline', () => {
  assert.deepEqual(Object.fromEntries(new URLSearchParams(taskQuery(defaultFilters, 'UTC'))), {
    timezone: 'UTC', sort: 'dueDate', view: 'all', page: '1', limit: '20',
  });
});

test('list encodes filters while global stats receive only the same timezone', async t => {
  const zone = 'America/New_York';
  const fetch = t.mock.method(globalThis, 'fetch', async () => ok({ total: 9 }));
  const query = taskQuery({ search: ' A&B + C ', view: 'overdue', status: 'all', priority: 'high',
    category: 'Design', sort: 'priority', page: 3 }, zone);
  assert.deepEqual(await listTasks(query), { total: 9 });
  await getStats(zone);
  const [list, stats] = fetch.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.credentials, 'include');
    return parseUrl(url);
  });
  assert.equal(list.pathname, '/api/tasks');
  assert.deepEqual(Object.fromEntries(list.searchParams), { search: 'A&B + C', view: 'overdue',
    timezone: zone, priority: 'high', category: 'Design', sort: 'priority', page: '3', limit: '20' });
  assert.equal(stats.pathname, '/api/tasks/stats');
  assert.deepEqual(Object.fromEntries(stats.searchParams), { timezone: zone });
});

test('checking and unchecking steps updates task status in both directions', () => {
  const task = { status: 'todo', steps: [{ title: 'Start', done: false }, { title: 'Finish', done: false }] };
  const partial = toggleStep(task, 0);
  assert.equal(partial.status, 'in_progress');
  const complete = toggleStep(partial, 1);
  assert.equal(complete.status, 'done');
  const reopened = toggleStep(complete, 0);
  assert.equal(reopened.status, 'in_progress');
  assert.deepEqual(toggleStep(reopened, 1), task);
});

test('writes fetch fresh CSRF tokens, persist steps by position, and limit AI inputs', async t => {
  const task = { id: 'abcdef012345abcdef012345', title: 'Plan', description: 'Work',
    steps: [{ title: 'Review', done: false }, { title: 'Review', done: false }] };
  const calls = [];
  let tokens = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = parseUrl(url).pathname;
    calls.push([path, options]);
    if (path === '/api/auth/csrf-token') return ok({ csrfToken: `token${++tokens}` });
    return ok({ provider: 'Mock AI', steps: [{ title: 'Review' }] });
  });
  await saveTask(null, { title: 'Plan' });
  await saveTask(task, { status: 'done' });
  await saveTask(task, toggleStep(task, 1));
  await deleteTask(task);
  for (const kind of ['description', 'breakdown']) {
    assert.equal((await suggest(kind, task)).provider, 'Mock AI');
  }
  assert.equal(task.steps[1].done, false);
  assert.equal(calls.length, 12);
  const writes = [];
  for (const [path, options] of calls) {
    assert.equal(options.credentials, 'include');
    if (path === '/api/auth/csrf-token') continue;
    assert.equal(options.headers['X-CSRF-Token'], `token${writes.length + 1}`);
    writes.push([path, options.method, options.body && JSON.parse(options.body)]);
  }
  const item = `/api/tasks/${task.id}`;
  assert.deepEqual(writes, [
    ['/api/tasks', 'POST', { title: 'Plan' }],
    [item, 'PATCH', { status: 'done' }],
    [item, 'PATCH', { status: 'in_progress', steps: [{ title: 'Review', done: false }, { title: 'Review', done: true }] }],
    [item, 'DELETE', undefined],
    ['/api/ai/description', 'POST', { title: 'Plan', description: 'Work' }],
    ['/api/ai/breakdown', 'POST', { title: 'Plan', description: 'Work' }],
  ]);
});

test('breakdown retry previews without writing; only the accepted edit joins saved steps', async t => {
  const task = { id: 'plan', title: 'Plan', status: 'done', steps: [{ title: 'Start', done: true }] };
  const patches = [];
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/csrf-token')) return ok({ csrfToken: 'token' });
    if (url.endsWith('/ai/breakdown')) return ok({ provider: 'Gemini', steps: ++attempts === 1 ? [] :
      [{ title: 'Ignore' }, { title: 'Review' }] });
    patches.push([options.method, parseUrl(url).pathname, JSON.parse(options.body)]);
    return ok({});
  });
  await assert.rejects(suggest('breakdown', task), /No usable steps/);
  const draft = await suggest('breakdown', task);
  assert.equal(draft.provider, 'Gemini');
  assert.throws(() => acceptStep(task.steps, '  '), /step title/);
  assert.deepEqual(patches, []);
  await saveTask(task, acceptStep(task.steps, ` ${draft.steps[1].title} notes `));
  assert.deepEqual(patches, [['PATCH', '/api/tasks/plan', { status: 'in_progress', steps: [
    { title: 'Start', done: true }, { title: 'Review notes', done: false } ] }]]);
  assert.equal(task.steps.length, 1);
});

test('401 remains distinguishable and missing CSRF prevents mutation', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ok({}));
  await assert.rejects(saveTask(null, { title: 'Test' }), /security token/);
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => Response.json({ error: { message: 'Expired' } }, { status: 401 }));
  await assert.rejects(getStats('UTC'), { status: 401, message: 'Expired' });
});

test('calendar deadlines expire after local day, timed deadlines at instant, done never overdue', () => {
  const now = new Date(2026, 2, 8, 23, 59, 59, 999);
  const task = { dueDate: '2026-03-08', status: 'todo' };
  assert.deepEqual(deadlineInfo(task, now), { label: 'Today', overdue: false });
  assert.equal(deadlineInfo(task, new Date(+now + 1)).overdue, true);
  const dueDate = new Date(+now - 1).toISOString();
  assert.equal(deadlineInfo({ dueDate }, now).overdue, true);
  assert.equal(deadlineInfo({ dueDate, status: 'done' }, now).overdue, false);
  assert.equal(deadlineInfo({ dueDate: null }, now).overdue, false);
});
