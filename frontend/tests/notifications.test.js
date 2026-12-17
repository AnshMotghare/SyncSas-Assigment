import test from 'node:test';
import assert from 'node:assert/strict';
import { notifications } from '../src/notifications.js';

const now = new Date(2026, 11, 17, 12).getTime();
const task = {id:'a', status:'todo', dueDate:'2026-12-17', assignedAt:new Date(now-1000).toISOString()};

test('assignment, warning and overdue are separate and survive dismissing a popup', () => {
  const items = notifications([task],{},now);
  assert.deepEqual(items.map(i=>i.kind).sort(),['assigned','soon']);
  const history = Object.fromEntries(items.map(i=>[i.id,'read']));
  assert.ok(notifications([task],history,now).every(i=>i.read && !i.fresh));
  const later = notifications([task],history,new Date(2026,11,18).getTime());
  assert.equal(later.length,3);
  assert.deepEqual(later.filter(i=>i.fresh).map(i=>i.kind),['overdue']);
  assert.deepEqual(notifications([],history,now),[]);
});

test('completed, future and already overdue tasks do not trigger false warnings', () => {
  assert.deepEqual(notifications([{...task,status:'done'}],{},now),[]);
  assert.deepEqual(notifications([{id:'b',dueDate:'2026-12-18'}],{},now),[]);
  assert.deepEqual(notifications([{id:'b',dueDate:new Date(now-1).toISOString()}],{},now).map(i=>i.kind),['overdue']);
  const dueDate = new Date(now+86400000).toISOString();
  assert.equal(notifications([{id:'b',dueDate}],{},now)[0].kind,'soon');
});
