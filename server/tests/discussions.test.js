import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { readConfig } from '../config/env.js';
import { User } from '../models/User.js';
import { Project } from '../models/Project.js';
import { Discussion } from '../models/Discussion.js';

test('Live discussions: member access, author controls and persistence', {
  skip: process.env.LIVE_DISCUSSIONS !== '1',
}, async t => {
  const config = readConfig(process.env);
  assert.ok(config.jwtSecret, 'JWT_SECRET required');
  assert.ok(config.mongoUri.startsWith('mongodb+srv://'), 'Atlas SRV required');
  t.after(() => mongoose.disconnect());
  try {
    await mongoose.connect(config.mongoUri, { autoCreate: false, autoIndex: false });
  } catch {
    throw new Error('Database connection failed');
  }
  assert.ok(mongoose.connection.name === 'sprout', 'Refusing non-sprout database');
  const name = `discussion-${randomUUID()}`;
  const emails = ['admin', 'member', 'stranger'].map(role => `${role}-${name}@example.org`);
  const temporary = { name, email: { $in: emails } };
  assert.equal(await User.countDocuments({ email: temporary.email }), 0);
  const server = createApp({ ...config, production: true }).listen(0, '127.0.0.1');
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
    return result.data;
  }

  async function register(email) {
    const client = { cookies: new Map() };
    client.token = (await request(client, 'GET', '/auth/csrf-token', 200)).csrfToken;
    const { user } = await request(client, 'POST', '/auth/register', 201, { name, email, password: randomUUID() });
    client.id = user.id;
    return client;
  }

  try {
    const admin = await register(emails[0]);
    const member = await register(emails[1]);
    const stranger = await register(emails[2]);
    const members = [{ user: admin.id, role: 'admin' }, { user: member.id, role: 'member' }];
    const [project, other] = await Project.insertMany([1, 2].map(() => ({ name, category: 'Design', members })));
    const path = `/projects/${project.id}/discussions`;
    const fields = { title: name, body: ' Shared plan ' };
    await request({ cookies: new Map() }, 'GET', path, 401);
    await request(stranger, 'GET', path, 404);
    await request(stranger, 'POST', path, 404, fields);
    await request(admin, 'GET', '/projects/invalid/discussions', 404);
    await request(admin, 'GET', `${path}?unknown=1`, 400);
    await request(member, 'POST', path, 403, fields, '');
    for (const invalid of [{ title: ' ' }, { title: 'x'.repeat(121) }, { body: null }, { body: 'x'.repeat(4001) },
      { body: { $ne: null } }, { body: '\0' }, { author: admin.id }, { replies: [] }]) {
      await request(member, 'POST', path, 400, { ...fields, ...invalid });
    }
    const { post } = await request(member, 'POST', path, 201, fields);
    assert.deepEqual(post, { id: post.id, title: name, body: 'Shared plan', author: name,
      mine: true, createdAt: post.createdAt, replies: [] });
    const thread = `${path}/${post.id}`;
    await request(member, 'DELETE', `/projects/${other.id}/discussions/${post.id}`, 404);
    await request(admin, 'PATCH', thread, 404, fields);
    await request(admin, 'DELETE', thread, 404);
    await request(member, 'PATCH', thread, 200, { ...fields, title: 'Updated' });
    const replies = `${thread}/replies`;
    await request(stranger, 'POST', replies, 404, { body: 'test' });
    await request(admin, 'POST', replies, 400, fields);
    await request(admin, 'POST', replies, 400, { body: ' ' });
    const result = await request(admin, 'POST', replies, 201, { body: 'First' });
    assert.equal(result.post.mine, false);
    assert.equal(result.post.replies[0].mine, true);
    const reply = `${replies}/${result.post.replies[0].id}`;
    await request(member, 'POST', replies, 201, { body: 'Second' });
    await request(member, 'PATCH', reply, 404, { body: 'Wrong author' });
    await request(member, 'DELETE', reply, 404);
    await request(admin, 'PATCH', reply, 400, { body: 'Invalid', author: member.id });
    await request(admin, 'PATCH', reply, 200, { body: 'Edited' });
    const { posts } = await request(member, 'GET', path, 200);
    assert.equal(posts[0].title, 'Updated');
    assert.deepEqual(posts[0].replies.map(r => [r.body, r.mine]), [['Edited', false], ['Second', true]]);
    assert.equal((await request(admin, 'DELETE', reply, 200)).post.replies.length, 1);
    await request(member, 'DELETE', thread, 403, undefined, '');
    await request(member, 'DELETE', thread, 200);
    assert.deepEqual(await request(admin, 'GET', path, 200), { posts: [] });
  } finally {
    server.close();
    const ids = await User.distinct('_id', temporary);
    const projects = { name, 'members.user': { $in: ids } };
    const discussions = { projectId: { $in: await Project.distinct('_id', projects) }, author: { $in: ids } };
    await Discussion.deleteMany(discussions);
    await Project.deleteMany(projects);
    await User.deleteMany({ ...temporary, _id: { $in: ids } });
    assert.equal(await Discussion.countDocuments(discussions), 0);
    assert.equal(await Project.countDocuments(projects), 0);
    assert.equal(await User.countDocuments(temporary), 0);
    t.diagnostic('Temporary discussions, projects and users removed');
  }
});
