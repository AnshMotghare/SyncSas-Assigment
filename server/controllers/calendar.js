import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { sendError } from '../middleware/errors.js';

export function calendarScope(user, projectIds, team) {
  return team ? { projectId: { $in: projectIds } }
    : { owner: user, projectId: { $in: [null, ...projectIds] } };
}

export async function calendar(req, res) {
  const { scope = 'mine' } = req.query;
  if (!['mine', 'team'].includes(scope) || Object.keys(req.query).some(k => k !== 'scope'))
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid calendar scope.');
  const projects = await Project.find({ 'members.user': req.user._id })
    .select('name members.user').populate('members.user', 'name').lean();
  const filter = calendarScope(req.user._id, projects.map(p => p._id), scope === 'team');
  // A lightweight projection across all pages, without descriptions, email or invitation data.
  const tasks = await Task.find(filter)
    .select('title status priority owner projectId createdAt completedAt dueDate assignments').lean();
  const people = new Map([[String(req.user._id), req.user.name]]);
  for (const p of projects) for (const { user } of p.members)
    if (user) people.set(String(user._id), user.name);
  res.set('Cache-Control', 'private, no-store');
  res.json({ success: true, data: {
    projects: projects.map(p => ({ id: String(p._id), name: p.name })),
    people: Object.fromEntries(people),
    tasks: tasks.map(({ _id, ...task }) => ({ id: String(_id), ...task })),
  } });
}
