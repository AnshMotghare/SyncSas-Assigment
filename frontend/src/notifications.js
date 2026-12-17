const day = 24 * 60 * 60 * 1000;

export function notifications(tasks, history, now = Date.now()) {
  const items = [];
  for (const task of tasks) {
    const assigned = Date.parse(task.assignedAt) || 0;
    const due = task.dueDate && Date.parse(task.dueDate.length === 10
      ? task.dueDate + 'T23:59:59.999' : task.dueDate);
    const add = (kind, at, active) => {
      const id = [task.id, assigned, kind, kind === 'assigned' ? '' : due].join(':');
      if (!active && !history[id]) return;
      items.push({ id, task, kind, at, read: history[id] === 'read', fresh: active && !history[id] });
    };
    const open = task.status !== 'done';
    if (assigned) add('assigned', assigned, open);
    if (due) {
      add('soon', Math.max(assigned, due - day), open && due >= now && due - now <= day);
      add('overdue', Math.max(assigned, due), open && due < now);
    }
  }
  return items.sort((a,b) => b.at - a.at || Number(b.kind === 'overdue') - Number(a.kind === 'overdue'));
}
