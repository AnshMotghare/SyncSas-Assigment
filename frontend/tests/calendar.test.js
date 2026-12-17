import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarEvents, dayKey, daysBetween, monthStart, monday, shift, stateOf, summarize } from '../src/calendar.js';

test('local dates cross week, leap day and year boundaries', () => {
  assert.equal(monday('2027-01-03'),'2026-12-28');
  assert.equal(monthStart('2026-12-31',1),'2027-01-01');
  assert.equal(daysBetween('2024-02-01',shift('2024-03-01',-1)).length,29);
  assert.equal(dayKey(new Date(2026,11,17,0,1)),'2026-12-17');
});

test('status respects local end of day, timed deadlines and completion', () => {
  const now = new Date(2026,11,17,12);
  const task = {status:'todo',dueDate:'2026-12-17'};
  assert.equal(stateOf(task,now),'upcoming');
  task.dueDate = new Date(2026,11,17,11).toISOString();
  assert.equal(stateOf(task,now),'overdue');
  assert.equal(stateOf({...task,status:'done'},now),'done');
});

test('assignment events follow the historical assignee and count tasks only once', () => {
  const tasks = [{owner:'b',priority:'high',createdAt:'2026-12-01',dueDate:'2026-12-12',
    assignments:[{at:'2026-12-01',to:'a',by:'lead'},{at:'2026-12-04',to:'b',by:'lead'}]},
    {owner:'a',priority:'medium',dueDate:'2026-12-15',status:'done',completedAt:'2026-12-10'}];
  const events = calendarEvents(tasks,'a');
  assert.equal(events.get('2026-12-01')[0].kind,'Assigned');
  assert.ok(!events.has('2026-12-04'));
  const summary = summarize(tasks,'2026-12-01','2026-12-31');
  assert.deepEqual(summary.workload,[['b',1]]);
  assert.equal(summary.completed,1);
  assert.equal(summary.finishes.get('2026-12-10'),1);
  assert.equal(summary.due.length,2);
});
