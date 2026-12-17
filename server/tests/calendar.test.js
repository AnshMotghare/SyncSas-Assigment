import test from 'node:test';
import assert from 'node:assert/strict';
import { initialTask, taskChanges, Task } from '../models/Task.js';
import { Project } from '../models/Project.js';
import { calendar } from '../controllers/calendar.js';

test('calendar filters by membership, excludes private work from team and strips user email', async t => {
  t.mock.method(Project, 'find', filter => {
    assert.deepEqual(filter, { 'members.user':'me' });
    return { select: () => ({ populate: () => ({ lean: async () => [
      { _id:'p', name:'Project', members:[{ user:{ _id:'a', name:'Ada', email:'private' } }] },
    ] }) }) };
  });
  const find = t.mock.method(Task, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  const req = { user:{ _id:'me', name:'Me' }, query:{} };
  const res = { set() {}, json(body) { assert.equal(JSON.stringify(body).includes('private'), false); } };
  await calendar(req,res);
  req.query.scope = 'team';
  await calendar(req,res);
  assert.deepEqual(find.mock.calls.map(c => c.arguments[0]), [
    { owner:'me', projectId:{ $in:[null,'p'] } }, { projectId:{ $in:['p'] } },
  ]);
});

test('only actual changes record completion or assignment', () => {
  const task = initialTask({ owner:'a', projectId:'p', status:'todo' }, 'admin');
  assert.equal(task.assignments[0].by,'admin');
  const change = taskChanges(task, { owner:'b', status:'done' }, 'admin');
  assert.equal(change.$push.assignments.to,'b');
  assert.ok(change.$set.completedAt instanceof Date);
  const done = { ...task, ...change.$set };
  assert.deepEqual(taskChanges(done,{owner:'b',status:'done'},'admin'), { $set:{owner:'b',status:'done'} });
  assert.equal(taskChanges(done,{status:'todo'},'b').$set.completedAt,null);
  assert.equal(initialTask({ owner:'me' },'me').assignments,undefined);
});
