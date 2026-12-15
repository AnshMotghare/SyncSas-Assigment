import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { readConfig } from '../config/env.js';
import { User } from '../models/User.js';
import { Task } from '../models/Task.js';

test('Atlas: sessions, task CRUD, stats and owner isolation', { skip: process.env.LIVE_TASKS !== '1' }, async t => {
  const config = readConfig(process.env);
  assert.ok(config.jwtSecret, 'JWT_SECRET required');
  t.after(() => mongoose.disconnect());
  try {
    await mongoose.connect(config.mongoUri, { autoIndex: false, autoCreate: false });
    assert.ok(mongoose.connection.name === 'sprout', 'Refusing non-sprout database');
    await User.createIndexes();
    await Task.createIndexes();
  } catch (err) {
    if (err.code === 'ERR_ASSERTION') throw err;
    throw new Error('Atlas connection or startup indexes failed');
  }

  const name = `tasks-${randomUUID()}`;
  const emails = [randomUUID(), randomUUID()].map(id => `${id}@example.org`);
  const temporary = { name, email: { $in: emails } };
  assert.equal(await User.countDocuments({ email: temporary.email }), 0);
  const server = createApp({ ...config, isReady: () => true }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(client, method, path, expected, body, overrides) {
    const headers = { origin: config.clientOrigin, 'content-type': 'application/json',
      cookie: [...client.cookies.values()].join('; '), 'x-csrf-token': client.token ?? '', ...overrides };
    const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
    assert.equal(response.status, expected, `${method} ${path}`);
    for (const cookie of response.headers.getSetCookie()) {
      client.cookies.set(cookie.split('=')[0], cookie.split(';')[0]);
    }
    const result = await response.json();
    assert.equal(result.success, expected < 400);
    return result.data;
  }

  async function signIn(email, password = randomUUID()) {
    const client = { cookies: new Map() };
    client.token = (await request(client, 'GET', '/auth/csrf-token', 200)).csrfToken;
    const credentials = { email, password };
    const { user } = await request(client, 'POST', '/auth/register', 201, { name, ...credentials });
    assert.equal(user.email, email);
    await request(client, 'POST', '/auth/logout', 200);
    await request(client, 'POST', '/auth/login', 200, credentials);
    assert.equal((await request(client, 'GET', '/auth/me', 200)).user.id, user.id);
    return client;
  }

  try {
    await request({ cookies: new Map() }, 'GET', '/tasks', 401);
    await request({ cookies: new Map() }, 'GET', '/tasks/stats', 401);
    const password = randomUUID();
    const a = await signIn(emails[0], password);
    const b = await signIn(emails[1]);
    const payload = { title: 'Plan', description: 'Outline', dueDate: '2028-02-29',
      category: 'Design', priority: 'high', steps: [{ title: 'Draft' }] };
    const { task } = await request(a, 'POST', '/tasks', 201, payload);
    assert.match(task.id, /^[a-f0-9]{24}$/);
    assert.ok(!('owner' in task) && !('_id' in task));
    assert.equal(task.status, 'todo');
    assert.equal(task.dueDate, payload.dueDate);
    assert.deepEqual(task.steps, [{ title: 'Draft', done: false }]);
    assert.ok(Date.parse(task.createdAt) <= Date.parse(task.updatedAt));
    const path = `/tasks/${task.id}`;
    assert.deepEqual((await request(a, 'GET', '/tasks', 200)).tasks, [task]);
    assert.deepEqual((await request(b, 'GET', '/tasks', 200)).tasks, []);
    assert.deepEqual((await request(b, 'GET', '/tasks/stats', 200)).stats, {
      total: 0, inProgress: 0, completed: 0, overdue: 0, completionPercentage: 0,
      categoryCounts: { Design: 0, Product: 0, Engineering: 0, Personal: 0 },
    });
    for (const query of ['timezone=Not/AZone', 'timezone=', 'timezone=UTC&timezone=UTC', 'status=done', 'owner=x']) {
      await request(a, 'GET', `/tasks/stats?${query}`, 400);
    }
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      await request(b, method, path, 404, method === 'PATCH' ? { title: 'Foreign' } : undefined);
    }
    for (const method of ['POST', 'PATCH', 'DELETE']) {
      const url = method === 'POST' ? '/tasks' : path;
      for (const headers of [{ 'x-csrf-token': '' }, { 'x-csrf-token': b.token }, { origin: 'https://invalid.example.org' }]) {
        await request(a, method, url, 403, payload, headers);
      }
    }
    await request(a, 'GET', '/tasks/invalid', 404);
    await request(a, 'PATCH', path, 400, {});
    await request(a, 'POST', '/tasks', 400, { description: 'Missing title' });
    for (const invalid of [{ title: ' ' }, { owner: task.id }, { createdAt: 1 }, { $set: {} },
      { description: 42 }, { priority: 'urgent' }, { status: 'started' }, { category: 'Other' },
      { steps: [{}] }, { steps: [{ title: 'x', done: 1 }] }, { steps: [{ title: 'x', extra: true }] },
      { dueDate: '2027-02-29' }, { dueDate: '2028-02-29T12:00' }, { dueDate: '2028-02-29T25:00Z' }]) {
      await request(a, 'POST', '/tasks', 400, { ...payload, ...invalid });
      await request(a, 'PATCH', path, 400, invalid);
    }
    assert.deepEqual((await request(a, 'GET', path, 200)).task, task);
    const patch = { status: 'in_progress', dueDate: '2028-02-29T23:30:00+05:30', steps: [{ title: 'Draft', done: true }] };
    const { task: updated } = await request(a, 'PATCH', path, 200, patch);
    assert.deepEqual(updated, { ...task, ...patch, updatedAt: updated.updatedAt });
    assert.ok(Date.parse(updated.updatedAt) > Date.parse(task.updatedAt));
    assert.deepEqual((await request(a, 'GET', path, 200)).task, updated);
    assert.equal((await request(a, 'PATCH', path, 200, { dueDate: null, status: 'done' })).task.dueDate, null);
    await request(a, 'DELETE', path, 200);
    await request(a, 'GET', path, 404);
    assert.deepEqual((await request(a, 'GET', '/tasks', 200)).tasks, []);

    const owner = (await User.findOne({ name, email: emails[0] }))._id;
    const list = query => request(a, 'GET', `/tasks?${new URLSearchParams(query)}`, 200);
    async function checkList(query, titles) {
      const { tasks, pagination } = await list(query);
      const { page = 1, limit = 20 } = query;
      assert.deepEqual(pagination, { page, limit, total: titles.length, totalPages: Math.ceil(titles.length / limit) });
      assert.deepEqual(tasks.map(item => item.title), titles.slice((page - 1) * limit, page * limit), JSON.stringify(query));
    }

    const alpha = 'Alpha A.B', beta = 'Beta', gamma = 'Gamma AxB';
    // UTC-11's current date is past in UTC+14 and not yet past in UTC-12.
    const foreignDay = new Date(Date.now() - 11 * 3600000).toISOString().slice(0, 10);
    await request(b, 'POST', '/tasks', 201, { ...payload, title: 'Foreign A.B', dueDate: foreignDay });
    assert.equal((await request(b, 'GET', '/tasks/stats?timezone=Etc/GMT%2B12', 200)).stats.overdue, 0);
    assert.equal((await request(b, 'GET', '/tasks/stats?timezone=Pacific/Kiritimati', 200)).stats.overdue, 1);
    await Task.insertMany([
      { owner, title: beta, description: 'See a.b here', priority: 'low', status: 'done', createdAt: new Date(3000) },
      { owner, ...payload, title: alpha, createdAt: new Date(1000) },
      { owner, title: gamma, dueDate: '2028-02-29T16:00:00Z', status: 'in_progress', createdAt: new Date(2000) },
    ]);
    await checkList({}, [gamma, alpha, beta]);
    const taskStates = async () => (await list({ sort: 'title' })).tasks.map(({ id, status }) => ({ id, status }));
    const before = await taskStates();
    assert.deepEqual(before.map(item => item.status), ['todo', 'done', 'in_progress']);
    await request(a, 'POST', '/auth/logout', 200);
    await request(a, 'POST', '/auth/login', 401, { email: emails[0], password: randomUUID() });
    await request(a, 'GET', '/auth/me', 401);
    await request(a, 'POST', '/auth/login', 200, { email: emails[0], password });
    assert.equal((await request(a, 'GET', '/auth/me', 200)).user.id, owner.toString());
    assert.deepEqual(await taskStates(), before);
    for (const { id } of before) await request(b, 'GET', `/tasks/${id}`, 404);
    // 16:00 UTC is already the next day in Tokyo, after the date-only deadline.
    await checkList({ view: 'all', sort: 'dueDate', timezone: 'Asia/Tokyo' }, [alpha, gamma, beta]);
    await checkList({ sort: 'priority' }, [alpha, gamma, beta]);
    await checkList({ sort: 'createdAt' }, [beta, gamma, alpha]);
    await checkList({ sort: 'title' }, [alpha, beta, gamma]);
    await checkList({ search: 'a.B' }, [alpha, beta]);
    await checkList({ search: 'a.B', status: 'done' }, [beta]);
    await checkList({ priority: 'high' }, [alpha]);
    await checkList({ category: 'Personal' }, [gamma, beta]);
    await checkList({ sort: 'title', page: 2, limit: 2 }, [alpha, beta, gamma]);
    await checkList({ limit: 100 }, [gamma, alpha, beta]);
    for (const query of ['limit=101', 'page=0', 'limit=0', 'status=started', 'priority=urgent',
      'category=Other', 'sort=unknown', 'view=unknown', 'timezone=Not/AZone']) {
      await request(a, 'GET', `/tasks?${query}`, 400);
    }

    // Pick a local clock between 06:00 and 18:00 so midnight cannot race the requests.
    const now = Date.now();
    const hour = 3600000;
    const tokyo = (new Date(now).getUTCHours() + 3) % 24 < 12;
    const timezone = tokyo ? 'Asia/Tokyo' : 'America/Sao_Paulo';
    const offset = tokyo ? 9 : -3;
    const day = delta => new Date(now + (offset + 24 * delta) * hour).toISOString().slice(0, 10);
    const instant = localHour => new Date(Date.parse(day(0)) + (localHour - offset) * hour).toISOString();
    const dates = [
      { title: 'Yesterday', dueDate: day(-1) },
      { title: 'Earlier', dueDate: instant(1), status: 'in_progress' },
      { title: 'Finished', dueDate: instant(2), status: 'done' },
      { title: 'Later', dueDate: instant(23) },
      { title: 'Today', dueDate: day(0) },
      { title: 'Tomorrow timed', dueDate: instant(25) },
      { title: 'Tomorrow', dueDate: day(1) },
      { title: 'Already done', dueDate: day(2), status: 'done' },
      { title: 'Undated' },
    ];
    await Task.insertMany(dates.map(item => ({ ...item, owner, category: 'Product' })));
    const local = { timezone, category: 'Product' };
    await checkList({ ...local, view: 'today' }, ['Earlier', 'Finished', 'Later', 'Today']);
    await checkList({ ...local, view: 'overdue' }, ['Yesterday', 'Earlier']);
    await checkList({ ...local, view: 'upcoming' }, ['Tomorrow timed', 'Tomorrow']);
    const overdue = (await list({ timezone, view: 'overdue' })).pagination.total;
    assert.deepEqual((await request(a, 'GET', `/tasks/stats?timezone=${timezone}`, 200)).stats, {
      total: 12, inProgress: 2, completed: 3, overdue, completionPercentage: 25,
      categoryCounts: { Design: 1, Product: 9, Engineering: 0, Personal: 2 },
    });

    // Identical sort keys must not duplicate or drop tasks across page boundaries.
    const ties = await Task.insertMany(Array.from({ length: 21 }, () => ({ owner, title: 'Tie', createdAt: new Date(1000) })));
    const ids = data => data.tasks.map(item => item.id);
    for (const sort of ['dueDate', 'priority', 'createdAt', 'title']) {
      const query = { search: 'Tie', sort };
      const full = ids(await list({ ...query, limit: 100 }));
      assert.deepEqual(new Set(full), new Set(ties.map(item => item.id)));
      const first = await list(query);
      assert.deepEqual(first.pagination, { page: 1, limit: 20, total: 21, totalPages: 2 });
      assert.deepEqual(ids(first), full.slice(0, 20));
      assert.deepEqual(ids(await list({ ...query, page: 2 })), full.slice(20));
    }

    const revoked = structuredClone(a);
    await request(a, 'POST', '/auth/logout', 200);
    await request(revoked, 'GET', '/auth/me', 401);
    await request(revoked, 'GET', '/tasks', 401);
    await request(revoked, 'POST', '/tasks', 401, payload);
    await request(b, 'POST', '/tasks', 201, { title: 'Cleanup check' });
    await request(b, 'POST', '/auth/logout', 200);
  } finally {
    server.close();
    const ids = await User.distinct('_id', temporary);
    const tasks = { owner: { $in: ids } };
    await Task.deleteMany(tasks);
    assert.equal(await Task.countDocuments(tasks), 0);
    await User.deleteMany({ ...temporary, _id: { $in: ids } });
    assert.equal(await User.countDocuments(temporary), 0);
    t.diagnostic(`Cleanup verified: ${ids.length} temporary users, zero remaining users or tasks for this run`);
  }
});
