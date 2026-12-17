import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { freshInvitation, invitations } from '../services/invitations.js';
import { createApp } from '../app.js';
import { readConfig } from '../config/env.js';
import { User } from '../models/User.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';

test('Gmail takes priority and SMTP failure falls back to Resend', async t => {
  const invite = { ...freshInvitation('admin'), _id: 'invite', email: 'member@example.org', role: 'member' };
  const sendMail = t.mock.fn(async () => ({ accepted: [invite.email] }));
  const create = t.mock.method(nodemailer, 'createTransport', () => ({ sendMail }));
  const resend = t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  const update = t.mock.method(Project, 'updateOne', async () => {});
  const env = { SMTP_USER: 'sender@example.org', SMTP_PASS: 'ab cd', RESEND_API_KEY: 'fake' };
  const service = invitations({ clientOrigin: 'https://example.org', jwtSecret: 'fake', env });
  const [options] = create.mock.calls[0].arguments;
  assert.equal(options.host, 'smtp.gmail.com');
  assert.equal(options.port, 587);
  assert.equal(options.requireTLS, true);
  assert.deepEqual(options.auth, { user: env.SMTP_USER, pass: 'abcd' });
  await service.deliver('project', invite, { projectName: 'Launch & <beta>', adminName: 'Jo "<img>"' });
  const [message] = sendMail.mock.calls[0].arguments;
  assert.equal(message.from, 'Sprout <sender@example.org>');
  assert.deepEqual(message.to, [invite.email]);
  const { link } = service.present('project', invite);
  assert.ok(message.text.includes(link));
  assert.ok(message.text.includes('Launch & <beta>'));
  assert.ok(message.html.includes('Launch &amp; &lt;beta&gt;'));
  assert.ok(message.html.includes('Jo &quot;&lt;img&gt;&quot;'));
  assert.ok(message.html.includes(`href="${link}"`));
  assert.ok(message.html.includes(`>${link}</a>`));
  const banner = 'src="https://sprout-frontend-77e3.onrender.com/sprout-rolling-hills.png"';
  assert.ok(message.html.includes(banner));
  for (const body of [message.text, message.html]) {
    for (const part of ['Join project', '48 hours', invite.email, 'Accept invitation', 'tasks']) assert.ok(body.includes(part));
  }
  sendMail.mock.mockImplementation(async () => { throw new Error('SMTP unavailable'); });
  await service.deliver('project', invite);
  assert.deepEqual(update.mock.calls.map(call => call.arguments[1].$set['invitations.$.delivery']), ['sent', 'failed']);
  assert.equal(resend.mock.callCount(), 1);
  resend.mock.mockImplementation(async () => Response.json({ id: 'welcome' }));
  assert.equal(await service.welcome({ name: 'Ada <admin>', email: 'ada@example.org' }), true);
  assert.equal(resend.mock.callCount(), 2);
  assert.ok(JSON.parse(resend.mock.calls[1].arguments[1].body).html.includes(banner));
});

test('Live projects: creation, sessions, membership and counts', { skip: process.env.LIVE_PROJECTS !== '1' }, async t => {
  const config = readConfig(process.env);
  assert.ok(config.jwtSecret, 'JWT_SECRET required');
  t.after(() => mongoose.disconnect());
  try {
    await mongoose.connect(config.mongoUri, { autoCreate: false, autoIndex: false });
  } catch {
    throw new Error('Database connection failed');
  }
  assert.ok(mongoose.connection.name === 'sprout', 'Refusing non-sprout database');
  const name = `projects-${randomUUID()}`;
  const emails = ['admin', 'member', 'stranger', 'future'].map(role => `${role}-${name}@example.org`);
  const temporary = { name, email: { $in: emails } };
  assert.equal(await User.countDocuments({ email: temporary.email }), 0);
  const sent = [];
  let fail = false;
  const mail = { apiKey: 'fake', from: 'Sprout <onboarding@resend.dev>', transport: async (url, options) => {
    sent.push({ url, ...options, body: JSON.parse(options.body) });
    return fail ? Response.json({ message: 'private diagnostic' }, { status: 403 }) : Response.json({ id: randomUUID() });
  } };
  const server = createApp({ ...config, mail, production: true }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(client, method, path, status, body, token = client.token) {
    const headers = { origin: config.clientOrigin, 'content-type': 'application/json',
      cookie: [...client.cookies.values()].join('; '), 'x-csrf-token': token ?? '' };
    const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
    assert.equal(response.status, status, `${method} ${path}`);
    for (const cookie of response.headers.getSetCookie()) {
      client.cookies.set(cookie.split('=')[0], cookie.split(';')[0]);
    }
    const result = await response.json();
    assert.equal(result.success, status < 400);
    return result.success ? result.data : result.error;
  }

  async function guest() {
    const client = { cookies: new Map() };
    client.token = (await request(client, 'GET', '/auth/csrf-token', 200)).csrfToken;
    return client;
  }
  async function register(email) {
    const client = await guest();
    client.credentials = { email, password: randomUUID() };
    const { user } = await request(client, 'POST', '/auth/register', 201, { name, ...client.credentials });
    client.id = user.id;
    return client;
  }

  try {
    const payload = { name, description: `Shared plan ${name}`, category: 'Design' };
    const anon = await guest();
    await request(anon, 'GET', '/projects', 401);
    await request(anon, 'POST', '/projects', 401, payload);
    const admin = await register(emails[0]);
    const member = await register(emails[1]);
    await request(admin, 'POST', '/projects', 403, payload, '');
    for (const invalid of [{ name: ' ' }, { name: 'x'.repeat(121) }, { description: null },
      { description: 'x'.repeat(2001) }, { role: 'admin' }, { members: [] }, { category: 'Other' },
      { memberEmails: emails[1] }, { memberEmails: [{ $ne: null }] }, { memberEmails: Array(21).fill(emails[1]) }]) {
      await request(admin, 'POST', '/projects', 400, { ...payload, ...invalid });
    }
    assert.deepEqual(await request(admin, 'GET', '/projects', 200), { projects: [] });
    const { project } = await request(admin, 'POST', '/projects', 201, { ...payload,
      memberEmails: [emails[0], emails[1].toUpperCase(), emails[1], emails[3]] });
    assert.match(project.id, /^[a-f0-9]{24}$/);
    const [first, future] = project.invitations;
    assert.equal(sent.length, 2);
    assert.equal(sent[0].url, 'https://api.resend.com/emails');
    assert.equal(sent[0].method, 'POST');
    assert.equal(sent[0].headers.Authorization, 'Bearer fake');
    assert.ok(sent[0].signal instanceof AbortSignal);
    assert.deepEqual(sent[0].body.to, [emails[1]]);
    assert.ok(sent[0].body.text.includes(first.link));
    assert.deepEqual(first, { id: first.id, role: 'member', email: emails[1], delivery: 'sent',
      expiresAt: first.expiresAt, link: first.link, status: 'pending' });
    assert.ok(Math.abs(Date.parse(first.expiresAt) - Date.now() - 48 * 3600_000) < 60000);
    assert.ok(first.link.startsWith(`${config.clientOrigin}/join#`));
    const token = invite => ({ token: invite.link.split('#')[1] });
    assert.match(token(first).token, /^[\w-]+$/);
    assert.ok(!JSON.stringify(await Project.findById(project.id)).includes(token(first).token));
    assert.deepEqual(project, { ...payload, id: project.id, role: 'admin', invitations: [first, future], members: [
      { id: admin.id, name, email: emails[0], role: 'admin', creator: true },
    ], totalTasks: 0, openTasks: 0, progress: 0 });
    const path = `/projects/${project.id}`;
    await request(admin, 'POST', '/auth/logout', 200);
    await request(admin, 'GET', path, 401);
    await request(admin, 'POST', '/auth/login', 200, admin.credentials);
    assert.deepEqual(await request(admin, 'GET', path, 200), { project });
    await request(admin, 'GET', '/projects/invalid', 404);
    const accept = '/invitations/accept';
    await request(member, 'GET', path, 404);
    await request(anon, 'POST', accept, 401, token(first));
    await request(admin, 'POST', accept, 403, token(first));
    await request(member, 'POST', accept, 400, { ...token(first), role: 'admin' });
    assert.deepEqual(await request(member, 'POST', accept, 200, token(first)), { projectId: project.id });
    await request(member, 'POST', accept, 400, token(first));
    first.status = 'accepted';
    delete first.link;
    project.members.push({ id: member.id, name, email: emails[1], role: 'member', creator: false });
    const stranger = await register(emails[2]);
    await request(stranger, 'GET', path, 404);
    assert.deepEqual(await request(stranger, 'GET', '/projects', 200), { projects: [] });

    const linked = { title: name, owner: admin.id, projectId: project.id };
    await Task.insertMany([{ ...linked, status: 'done' }, { ...linked, owner: member.id, status: 'done' },
      { ...linked, status: 'in_progress' }, { title: name, owner: admin.id }]);
    const counted = { ...project, totalTasks: 3, openTasks: 1, progress: 67 };
    assert.deepEqual(await request(admin, 'GET', '/projects', 200), { projects: [counted] });
    const shared = { ...counted, role: 'member' };
    delete shared.invitations;
    assert.deepEqual(await request(member, 'GET', '/projects', 200), { projects: [shared] });
    assert.deepEqual(await request(member, 'GET', path, 200), { project: shared });

    const members = `${path}/members`;
    const tasks = `${path}/tasks`;
    const invite = { email: emails[2].toUpperCase(), role: 'member' };
    await request(stranger, 'GET', tasks, 404);
    await request(stranger, 'POST', tasks, 404, { title: name });
    await request(member, 'POST', members, 403, invite);
    await request(admin, 'POST', members, 400, { ...invite, email: 'invalid' });
    await request(admin, 'POST', members, 409, { ...invite, email: emails[1] });
    const pending = `${path}/invitations/${future.id}`;
    await request(member, 'DELETE', pending, 403);
    await request(member, 'POST', `${pending}/resend`, 403);
    const cancelled = await request(admin, 'DELETE', pending, 200);
    assert.deepEqual(cancelled.project.invitations, [first]);
    const later = { ...invite, email: emails[3], role: 'admin' };
    const issued = (await request(admin, 'POST', members, 201, later)).project.invitations.at(-1);
    const newUser = await register(emails[3]);
    await request(newUser, 'POST', accept, 400, token(future));
    await request(newUser, 'GET', path, 404);
    await Project.updateOne({ _id: project.id, 'invitations._id': issued.id },
      { $set: { 'invitations.$.expiresAt': new Date(0) } });
    await request(newUser, 'POST', accept, 400, token(issued));
    const expired = (await request(admin, 'GET', path, 200)).project.invitations.at(-1);
    assert.equal(expired.status, 'expired');
    assert.ok(!('link' in expired));
    const resend = `${path}/invitations/${issued.id}/resend`;
    fail = true;
    const failed = (await request(admin, 'POST', resend, 200)).project.invitations.at(-1);
    assert.equal(failed.delivery, 'failed');
    assert.ok(!JSON.stringify(failed).includes('private diagnostic'));
    fail = false;
    const rotated = (await request(admin, 'POST', resend, 200)).project.invitations.at(-1);
    assert.notEqual(rotated.link, failed.link);
    await request(newUser, 'POST', accept, 400, token(failed));
    await request(newUser, 'POST', accept, 200, token(rotated));
    const revoked = (await request(newUser, 'POST', members, 201, invite)).project.invitations.at(-1);
    await request(admin, 'DELETE', `${members}/${newUser.id}`, 200);
    await request(stranger, 'POST', accept, 400, token(revoked));
    await request(admin, 'POST', tasks, 400, { title: name, assigneeId: stranger.id });
    const invited = (await request(admin, 'POST', members, 201, invite)).project.invitations.at(-1);
    await request(admin, 'POST', members, 409, invite);
    await request(stranger, 'GET', path, 404);
    await request(stranger, 'POST', accept, 200, token(invited));
    const target = `${members}/${stranger.id}`;
    await request(member, 'PATCH', target, 403, { role: 'admin' });
    await request(admin, 'PATCH', target, 200, { role: 'admin' });
    assert.equal((await request(stranger, 'GET', path, 200)).project.role, 'admin');
    await request(stranger, 'PATCH', `${members}/${admin.id}`, 403, { role: 'member' });
    await request(stranger, 'DELETE', `${members}/${admin.id}`, 403);
    await request(admin, 'PATCH', target, 200, { role: 'member' });
    await request(stranger, 'DELETE', `${members}/${member.id}`, 403);

    const assignment = { title: name, assigneeId: stranger.id, category: 'Design' };
    await request(member, 'POST', tasks, 403, assignment);
    await request(admin, 'POST', tasks, 400, { ...assignment, status: 'invalid' });
    const { task } = await request(admin, 'POST', tasks, 201, assignment);
    assert.equal(task.assigneeId, stranger.id);
    assert.equal(task.projectId, project.id);
    assert.ok(!('owner' in task));
    const nested = `${tasks}/${task.id}`;
    const direct = `/tasks/${task.id}`;
    const listed = (await request(member, 'GET', tasks, 200)).tasks;
    assert.equal(listed.length, 4);
    assert.deepEqual(listed.find(item => item.id === task.id), task);
    assert.deepEqual((await request(stranger, 'GET', '/tasks', 200)).tasks, [task]);
    assert.deepEqual(await request(stranger, 'GET', direct, 200), { task });
    await request(admin, 'GET', direct, 404);
    await request(member, 'PATCH', nested, 403, { status: 'done' });
    await request(member, 'DELETE', nested, 403);
    await request(stranger, 'PATCH', nested, 403, { assigneeId: member.id });
    await request(stranger, 'PATCH', direct, 400, { assigneeId: member.id });
    await request(stranger, 'PATCH', nested, 200, { priority: 'high' });
    await request(stranger, 'PATCH', direct, 200, { status: 'done' });
    const stats = async client => (await request(client, 'GET', '/tasks/stats', 200)).stats;
    const completed = await stats(stranger);
    assert.equal(completed.total, 1);
    assert.equal(completed.completed, 1);
    assert.equal(completed.categoryCounts.Design, 1);
    await request(admin, 'DELETE', target, 409);
    await request(admin, 'PATCH', nested, 200, { assigneeId: member.id });
    const moved = (await request(member, 'GET', direct, 200)).task;
    assert.equal(moved.assigneeId, member.id);
    assert.equal(moved.priority, 'high');
    await request(member, 'PATCH', direct, 403, { title: 'Member cannot rename project task' });
    assert.equal((await stats(member)).completed, 2);
    assert.equal((await stats(stranger)).total, 0);
    await request(stranger, 'DELETE', direct, 404);
    await request(admin, 'DELETE', target, 200);
    await request(stranger, 'GET', path, 404);
    await request(stranger, 'GET', tasks, 404);
    await request(member, 'DELETE', direct, 403);
    await request(admin, 'DELETE', direct, 200);
    await request(member, 'POST', tasks, 403, { title: name });
    const personal = (await request(member, 'POST', '/tasks', 201, { title: name })).task;
    await request(admin, 'GET', `/tasks/${personal.id}`, 404);
    await request(admin, 'DELETE', `${tasks}/${personal.id}`, 404);
    assert.deepEqual(await request(member, 'GET', path, 200), { project: shared });

    const requests = `${path}/task-requests`;
    const taskRequest = (await request(member, 'POST', requests, 201,
      { title: 'Review the new task', description: 'Please add this to the sprint.', category: 'Product' })).request;
    assert.equal(taskRequest.status, 'pending');
    assert.equal((await request(member, 'GET', requests, 200)).requests.length, 1);
    assert.equal((await request(admin, 'GET', requests, 200)).requests.length, 1);
    const approved = (await request(admin, 'PATCH', `${requests}/${taskRequest.id}`, 200, { status: 'approved' }));
    assert.equal(approved.request.status, 'approved');
    assert.equal(approved.task.assigneeId, member.id);
    await request(admin, 'DELETE', `${tasks}/${approved.task.id}`, 200);

    // Even stale assignments must not grant access after removal.
    const stale = await Task.create({ ...linked, owner: stranger.id });
    assert.deepEqual((await request(stranger, 'GET', '/tasks', 200)).tasks, []);
    assert.equal((await stats(stranger)).total, 0);
    await request(stranger, 'GET', `/tasks/${stale.id}`, 404);
    await request(stranger, 'PATCH', `/tasks/${stale.id}`, 404, { status: 'done' });
    await request(stranger, 'DELETE', `/tasks/${stale.id}`, 404);
  } finally {
    server.close();
    const ids = await User.distinct('_id', temporary);
    const tasks = { owner: { $in: ids }, title: name };
    const projects = { 'members.user': { $in: ids }, $or: [{ name }, { description: `Shared plan ${name}` }] };
    await Task.deleteMany(tasks);
    await Project.deleteMany(projects);
    assert.equal(await Task.countDocuments(tasks), 0);
    assert.equal(await Project.countDocuments(projects), 0);
    await User.deleteMany({ ...temporary, _id: { $in: ids } });
    assert.equal(await User.countDocuments(temporary), 0);
    t.diagnostic('Temporary projects, tasks and users removed');
  }
});
