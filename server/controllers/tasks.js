import { Task, initialTask, taskChanges } from '../models/Task.js';
import { Project } from '../models/Project.js';
import { sendError } from '../middleware/errors.js';
import { categories, parseTaskQuery, priorities } from '../validators/tasks.js';

export const publicTask = ({ _id, id = String(_id), title, description, status, priority, category, dueDate, steps, createdAt, updatedAt, projectId, owner }) =>
  ({ id, title, description, status, priority, category, dueDate, steps, createdAt, updatedAt,
    ...(projectId && { projectId: String(projectId), assigneeId: String(owner) }) });
async function owned(req) {
  const owner = req.user._id;
  const projects = await Project.distinct('_id', { 'members.user': owner });
  // Null also matches personal tasks with no projectId field.
  return { owner, projectId: { $in: [null, ...projects] }, ...(req.params.id && { _id: req.params.id }) };
}
async function projectAdmin(req, task) {
  return !task.projectId || await Project.exists({ _id: task.projectId,
    members: { $elemMatch: { user: req.user._id, role: 'admin' } } });
}
export const notFound = res => sendError(res, 404, 'NOT_FOUND', 'Task not found.');

function respond(res, task, status = 200) {
  if (!task) return notFound(res);
  res.status(status).json({ success: true, data: { task: publicTask(task) } });
}

export async function createTask(req, res) {
  respond(res, await Task.create(initialTask({ ...req.body, owner: req.user._id }, req.user._id)), 201);
}

const sorts = {
  dueDate: { undated: 1, deadline: 1 },
  priority: { priorityRank: -1 },
  createdAt: { createdAt: -1 },
  title: { title: 1 },
};

// Resolve calendar dates in the requested zone, not as 24 hours from midnight.
const deadline = timezone => ({ $cond: [
  { $eq: [{ $strLenBytes: { $ifNull: ['$dueDate', ''] } }, 10] },
  { $dateFromString: { dateString: { $concat: ['$dueDate', 'T23:59:59.999'] }, timezone } },
  { $toDate: '$dueDate' },
] });
const open = { $ne: ['$status', 'done'] };
const isOverdue = { $and: [open, { $ne: ['$deadline', null] }, { $lt: ['$deadline', '$$NOW'] }] };

export async function notificationTasks(req, res) {
  const tasks = await Task.find({ ...await owned(req),
    $or: [{ dueDate: { $ne: null } }, { 'assignments.0': { $exists: true } }],
  }).select({ title: 1, dueDate: 1, status: 1, projectId: 1, assignments: { $slice: -1 } }).lean();
  res.set('Cache-Control', 'private, no-store');
  res.json({ success: true, data: { tasks: tasks.map(task => ({
    id: task._id, title: task.title, status: task.status, dueDate: task.dueDate,
    projectId: task.projectId, assignedAt: task.assignments?.[0]?.at,
  })) } });
}

export async function taskStats(req, res) {
  const params = req.query;
  const query = Object.keys(params).every(key => key === 'timezone') && parseTaskQuery(params);
  if (!query) return sendError(res, 400, 'BAD_REQUEST', 'Invalid task query.');

  const count = condition => ({ $sum: { $cond: [condition, 1, 0] } });
  const [row = {}] = await Task.aggregate([
    { $match: await owned(req) },
    { $set: { deadline: deadline(query.timezone) } },
    { $group: {
      _id: null, total: { $sum: 1 },
      inProgress: count({ $eq: ['$status', 'in_progress'] }),
      completed: count({ $eq: ['$status', 'done'] }),
      overdue: count(isOverdue),
      ...Object.fromEntries(categories.map(name => [name, count({ $eq: ['$category', name] })])),
    } },
  ]);
  const { total = 0, inProgress = 0, completed = 0, overdue = 0 } = row;
  const completionPercentage = total ? Math.round(completed * 100 / total) : 0;
  const categoryCounts = Object.fromEntries(categories.map(name => [name, row[name] ?? 0]));
  const stats = { total, inProgress, completed, overdue, completionPercentage, categoryCounts };
  res.json({ success: true, data: { stats } });
}

export async function listTasks(req, res) {
  const query = parseTaskQuery(req.query);
  if (!query) return sendError(res, 400, 'BAD_REQUEST', 'Invalid task query.');
  const { page, limit, sort, view, timezone, search } = query;
  const match = await owned(req);
  for (const field of ['status', 'priority', 'category']) {
    if (query[field]) match[field] = query[field];
  }
  if (search) {
    const literal = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    match.$or = [{ title: literal }, { description: literal }];
  }
  if (view !== 'all') match.dueDate = { $ne: null };
  const pipeline = [{ $match: match }];
  if (sort === 'dueDate' || view !== 'all') {
    pipeline.push({ $set: {
      undated: { $eq: ['$dueDate', null] },
      deadline: deadline(timezone),
    } });
  }
  if (view !== 'all') {
    const day = date => ({ $dateToString: { date, timezone, format: '%Y-%m-%d' } });
    const today = day('$$NOW');
    const due = day('$deadline');
    const views = {
      today: { $eq: [due, today] },
      upcoming: { $and: [open, { $gt: [due, today] }] },
      overdue: isOverdue,
    };
    pipeline.push({ $match: { $expr: views[view] } });
  }
  if (sort === 'priority') {
    pipeline.push({ $set: { priorityRank: { $indexOfArray: [priorities, '$priority'] } } });
  }
  pipeline.push({ $facet: {
    tasks: [{ $sort: { ...sorts[sort], _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
    counts: [{ $count: 'total' }],
  } });
  const aggregation = Task.aggregate(pipeline);
  if (sort === 'title') aggregation.collation({ locale: 'en', strength: 2 });
  const [{ tasks, counts }] = await aggregation;
  const total = counts[0]?.total ?? 0;
  const pagination = { page, limit, total, totalPages: Math.ceil(total / limit) };
  res.json({ success: true, data: { tasks: tasks.map(publicTask), pagination } });
}

export async function getTask(req, res) {
  respond(res, await Task.findOne(await owned(req)));
}

export async function updateTask(req, res) {
  const current = await Task.findOne(await owned(req)).select('projectId owner status');
  if (!current) return notFound(res);
  if (!await projectAdmin(req, current) && !Object.keys(req.body).every(key => key === 'status' || key === 'steps')) {
    return sendError(res, 403, 'FORBIDDEN', 'Insufficient project permissions.');
  }
  respond(res, await Task.findOneAndUpdate({ _id: current._id, owner: req.user._id }, taskChanges(current, req.body, req.user._id), {
    returnDocument: 'after', runValidators: true,
  }));
}

export async function deleteTask(req, res) {
  const current = await Task.findOne(await owned(req)).select('projectId');
  if (!current) return notFound(res);
  if (!await projectAdmin(req, current)) return sendError(res, 403, 'FORBIDDEN', 'Insufficient project permissions.');
  const result = await Task.deleteOne({ _id: current._id });
  if (!result.deletedCount) return notFound(res);
  res.json({ success: true, data: null });
}
