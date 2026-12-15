import test from 'node:test';
import assert from 'node:assert/strict';
import { suggest } from '../src/dashboard.js';
import { createProject, listProjects, getProject, listProjectTasks, saveProjectTask, deleteProjectTask, addMember, changeRole, removeMember, resendInvitation, cancelInvitation, acceptInvitation } from '../src/services/projects.js';

test('project description generation posts only the project title', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('csrf-token')) return Response.json({ success: true, data: { csrfToken: 'token' } });
    assert.equal(url, '/api/ai/description');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { title: 'Launch' });
    return Response.json({ success: true, data: { description: 'Prepare the launch.' } });
  });
  const draft = await suggest('description', { title: 'Launch' });
  assert.equal(draft.description, 'Prepare the launch.');
});

test('project creation preserves failed deliveries and sends invite emails through CSRF-protected POST', async t => {
  const project = { id: '1', name: 'Launch', description: '', category: 'Product', invitations: [{ status: 'pending', delivery: 'failed' }] };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options });
    const data = url.endsWith('csrf-token') ? { csrfToken: 'token' } : options.method === 'POST' ? { project } : { projects: [project] };
    return Response.json({ success: true, data });
  });
  assert.deepEqual(await listProjects(), [project]);
  assert.equal(calls[0].url, '/api/projects');
  const values = { name: ' Launch ', description: '', category: 'Product', memberEmails: ['a@example.org', 'b@example.org'] };
  assert.deepEqual(await createProject(values), project);
  assert.equal(calls[2].url, '/api/projects');
  assert.equal(calls[2].headers['X-CSRF-Token'], 'token');
  assert.deepEqual(JSON.parse(calls[2].body), { name: 'Launch', description: '', category: 'Product', memberEmails: ['a@example.org', 'b@example.org'] });
  await createProject({ ...values, memberEmails: [] });
  assert.ok(!('memberEmails' in JSON.parse(calls[4].body)));
});

test('invitation writes return updated projects and send acceptance tokens only in the body', async t => {
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('csrf-token')) return Response.json({ success: true, data: { csrfToken: 'csrf' } });
    writes.push([options.method, url, options.body && JSON.parse(options.body), options.headers['X-CSRF-Token']]);
    if (url.endsWith('/accept')) {
      if (JSON.parse(options.body).token === 'wrong') return Response.json({ success: false, error: { message: 'Wrong account' } }, { status: 403 });
      return Response.json({ success: true, data: { projectId: 'p' } });
    }
    const invitations = options.method === 'DELETE' ? [] : [{ id: 'i', link: url.endsWith('/resend') ? '/join#new_1-' : '/join#old' }];
    return Response.json({ success: true, data: { project: { members: [], invitations } } });
  });
  const { project } = await addMember('p', 'future@example.org', 'admin');
  assert.deepEqual(project.members, []);
  assert.equal(project.invitations[0].link, '/join#old');
  assert.equal((await resendInvitation('p', 'i')).project.invitations[0].link, '/join#new_1-');
  assert.deepEqual((await cancelInvitation('p', 'i')).project.invitations, []);
  await assert.rejects(acceptInvitation('wrong'), { status: 403, message: 'Wrong account' });
  assert.deepEqual(await acceptInvitation('new_1-'), { projectId: 'p' });
  assert.deepEqual(writes, [
    ['POST', '/api/projects/p/members', { email: 'future@example.org', role: 'admin' }, 'csrf'],
    ['POST', '/api/projects/p/invitations/i/resend', undefined, 'csrf'],
    ['DELETE', '/api/projects/p/invitations/i', undefined, 'csrf'],
    ['POST', '/api/invitations/accept', { token: 'wrong' }, 'csrf'],
    ['POST', '/api/invitations/accept', { token: 'new_1-' }, 'csrf'],
  ]);
});

test('project detail and mutations stay project-scoped and propagate assignment conflicts', async t => {
  const project = { id: 'p', members: [{ id: 'u', role: 'admin', creator: true }] };
  const task = { id: 't', projectId: 'p', assigneeId: 'u' };
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('csrf-token')) return Response.json({ success: true, data: { csrfToken: 'token' } });
    if (options.method) {
      writes.push([options.method, url, options.body && JSON.parse(options.body), options.headers['X-CSRF-Token']]);
      if (options.method === 'DELETE' && url.includes('/members/')) {
        return Response.json({ success: false, error: { message: 'Reassign tasks first' } }, { status: 409 });
      }
    }
    const data = url === '/api/projects/p' ? { project } : url === '/api/projects/p/tasks' ? { tasks: [task] } : {};
    return Response.json({ success: true, data });
  });
  assert.deepEqual(await getProject('p'), project);
  assert.deepEqual(await listProjectTasks('p'), [task]);
  const payload = { title: 'Launch', assigneeId: 'u', steps: [] };
  await saveProjectTask('p', null, payload);
  await saveProjectTask('p', task, { status: 'done' });
  await deleteProjectTask('p', 't');
  await addMember('p', ' a@example.org ', 'member');
  await changeRole('p', 'v', 'admin');
  await assert.rejects(removeMember('p', 'v'), { status: 409, message: 'Reassign tasks first' });
  assert.deepEqual(writes, [
    ['POST', '/api/projects/p/tasks', payload, 'token'],
    ['PATCH', '/api/projects/p/tasks/t', { status: 'done' }, 'token'],
    ['DELETE', '/api/projects/p/tasks/t', undefined, 'token'],
    ['POST', '/api/projects/p/members', { email: 'a@example.org', role: 'member' }, 'token'],
    ['PATCH', '/api/projects/p/members/v', { role: 'admin' }, 'token'],
    ['DELETE', '/api/projects/p/members/v', undefined, 'token'],
  ]);
});
