import { Router } from 'express';
import { sendError } from '../middleware/errors.js';
import { Project } from '../models/Project.js';
import { Task, initialTask, taskChanges } from '../models/Task.js';
import { TaskRequest } from '../models/TaskRequest.js';
import { User, signupEmail } from '../models/User.js';
import { categories, validTask } from '../validators/tasks.js';
import { publicTask } from '../controllers/tasks.js';
import { freshInvitation } from '../services/invitations.js';

export const projectRouter = Router();
const notFound = res => sendError(res, 404, 'NOT_FOUND', 'Project not found.');
const text = (value, max) => typeof value === 'string' && value.length <= max &&
  value.isWellFormed() && !value.includes('\0');

async function visibleProjects({ user, invites }, id) {
  const filter = { 'members.user': user._id };
  if (id) filter._id = id;
  const projects = await Project.find(filter).sort({ createdAt: -1, _id: -1 })
    .populate('members.user', 'name email').lean();
  if (!projects.length) return [];

  const counts = await Task.aggregate([
    { $match: { projectId: { $in: projects.map(project => project._id) } } },
    { $group: { _id: '$projectId', totalTasks: { $sum: 1 },
      completed: { $sum: { $cond: [{ $eq: ['$status', 'done'] }, 1, 0] } } } },
  ]);
  const byProject = new Map(counts.map(row => [String(row._id), row]));
  return projects.map(({ _id, name, description, category, members, invitations = [] }) => {
    const id = String(_id);
    const { totalTasks = 0, completed = 0 } = byProject.get(id) ?? {};
    const roster = members.flatMap(({ user, role }, index) => user ?
      [{ id: String(user._id), name: user.name, email: user.email, role, creator: index === 0 }] : []);
    const role = roster.find(member => member.id === user.id).role;
    return { id, name, description, category, role,
      ...(role === 'admin' && { invitations: invitations.map(invite => invites.present(id, invite)) }),
      members: roster, totalTasks, openTasks: totalTasks - completed,
      progress: totalTasks ? Math.round(completed * 100 / totalTasks) : 0 };
  });
}

projectRouter.use((req, res, next) => {
  if (Object.keys(req.query).length) return sendError(res, 400, 'BAD_REQUEST', 'Invalid project query.');
  next();
});

projectRouter.get('/', async (req, res) => {
  const projects = await visibleProjects(req);
  res.json({ success: true, data: { projects } });
});

projectRouter.get('/:id', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return notFound(res);
  const [project] = await visibleProjects(req, req.params.id);
  if (!project) return notFound(res);
  res.json({ success: true, data: { project } });
});

projectRouter.post('/', async (req, res) => {
  const { name, description, category, memberEmails = [] } = req.body ?? {};
  const invalid = () => sendError(res, 400, 'BAD_REQUEST', 'Invalid project fields.');
  if (!text(name, 120) || !name.trim() || !text(description, 2000) || !categories.includes(category) ||
      !Object.keys(req.body).every(key => ['name', 'description', 'category', 'memberEmails'].includes(key)) ||
      !Array.isArray(memberEmails) || memberEmails.length > 20 ||
      !memberEmails.every(email => text(email, 254) && signupEmail.test(email.trim()))) return invalid();

  const emails = new Set(memberEmails.map(email => email.trim().toLowerCase()));
  emails.delete(req.user.email);
  if (!req.invites.reserve(req, [...emails])) return sendError(res, ...limited);
  const members = [{ user: req.user._id, role: 'admin' }];
  const invitations = [...emails].map(email => ({ email, role: 'member', ...freshInvitation(req.user._id) }));
  const created = await Project.create({ name, description, category, members, invitations });
  const context = { projectName: created.name, adminName: req.user.name };
  await Promise.all(created.invitations.map(invite => req.invites.dispatch(created.id, invite, context)));
  const [project] = await visibleProjects(req, created._id);
  res.status(201).json({ success: true, data: { project } });
});

const forbidden = [403, 'FORBIDDEN', 'Insufficient project permissions.'];
const limited = [429, 'RATE_LIMITED', 'Try again later.'];
const invalidMember = [400, 'BAD_REQUEST', 'Invalid member fields.'];
const invalidTask = [400, 'BAD_REQUEST', 'Invalid task fields.'];
const invalidRequest = [400, 'BAD_REQUEST', 'Invalid task request fields.'];
const scope = req => ({ _id: req.params.id, 'members.user': req.user._id });

function mutate(change) {
  return async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return notFound(res);
    const result = await Project.db.transaction(async session => {
      const project = await Project.findOne(scope(req)).session(session);
      if (!project) return [404, 'NOT_FOUND', 'Project not found.'];
      const admin = project.members.some(m => m.user.equals(req.user._id) && m.role === 'admin');
      return change(req, project, admin, session);
    });
    if (Array.isArray(result)) return sendError(res, ...result);
    // Send only after commit, never inside a retried transaction.
    if (result?.invite) await req.invites.dispatch(req.params.id.toLowerCase(), result.invite,
      { projectName: result.projectName, adminName: req.user.name });
    const data = result && !result.invite ? result : { project: (await visibleProjects(req, req.params.id))[0] ?? null };
    res.status(req.method === 'POST' && !req.params.inviteId ? 201 : 200).json({ success: true, data });
  };
}

const changeMember = mutate(async (req, project, admin, session) => {
  if (!admin) return forbidden;
  const { email, role } = req.body ?? {};
  const adding = req.method === 'POST';
  if (req.method === 'DELETE' && req.body !== undefined &&
      (!req.body || Array.isArray(req.body) || Object.keys(req.body).length)) return invalidMember;
  if (req.method !== 'DELETE' && (!['admin', 'member'].includes(role) ||
      Object.keys(req.body).length !== (adding ? 2 : 1))) return invalidMember;
  if (adding) {
    if (!text(email, 254) || !signupEmail.test(email.trim())) return invalidMember;
    const normalized = email.trim().toLowerCase();
    if (project.invitations.some(i => i.email === normalized && !i.accepted)) {
      return [409, 'CONFLICT', 'Invitation already exists. Resend or cancel it.'];
    }
    if (await User.exists({ email: normalized, _id: { $in: project.members.map(m => m.user) } }).session(session)) {
      return [409, 'CONFLICT', 'Already a member.'];
    }
    if (!req.invites.reserve(req, [normalized])) return limited;
    project.invitations.push({ email: normalized, role, ...freshInvitation(req.user._id) });
    await project.save({ session });
    return { invite: project.invitations.at(-1), projectName: project.name };
  } else {
    const index = project.members.findIndex(m => m.user.equals(req.params.userId));
    if (index < 0) return [404, 'NOT_FOUND', 'Member not found.'];
    if (!index) return forbidden;
    const target = project.members[index];
    if (target.role === 'admin' && role !== 'admin') {
      project.invitations = project.invitations.filter(i => i.accepted || !i.invitedBy.equals(target.user));
    }
    if (req.method === 'DELETE') {
      if (await Task.exists({ projectId: project._id, owner: project.members[index].user }).session(session)) {
        return [409, 'CONFLICT', 'Reassign this member’s tasks before removal.'];
      }
      project.members.splice(index, 1);
    } else project.members[index].role = role;
  }
  await project.save({ session });
});

projectRouter.post('/:id/members', changeMember);
projectRouter.route('/:id/members/:userId').patch(changeMember).delete(changeMember);

const changeInvitation = mutate(async (req, project, admin, session) => {
  if (!admin) return forbidden;
  if (req.body !== undefined && (!req.body || Array.isArray(req.body) || Object.keys(req.body).length)) {
    return [400, 'BAD_REQUEST', 'Unexpected invitation fields.'];
  }
  const { inviteId } = req.params;
  const invite = /^[a-f\d]{24}$/i.test(inviteId) && project.invitations.id(inviteId);
  if (!invite) return [404, 'NOT_FOUND', 'Invitation not found.'];
  if (invite.accepted) return [409, 'CONFLICT', 'Invitation already accepted.'];
  if (req.method === 'DELETE') invite.deleteOne();
  else {
    if (!req.invites.reserve(req, [invite.email])) return limited;
    invite.set(freshInvitation(req.user._id));
  }
  await project.save({ session });
  if (req.method === 'POST') return { invite, projectName: project.name };
});

projectRouter.post('/:id/invitations/:inviteId/resend', changeInvitation);
projectRouter.delete('/:id/invitations/:inviteId', changeInvitation);

projectRouter.get('/:id/tasks', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id) || !await Project.exists(scope(req))) return notFound(res);
  const tasks = await Task.find({ projectId: req.params.id }).sort({ createdAt: -1, _id: -1 }).lean();
  res.json({ success: true, data: { tasks: tasks.map(publicTask) } });
});

const publicRequest = ({ _id, projectId, requester, title, description, priority, category, status, createdAt, reviewedAt }) => ({
  id: String(_id), projectId: String(projectId), requester: requester?.name ?? 'Project member',
  requesterId: String(requester?._id ?? requester), title, description, priority, category, status, createdAt, reviewedAt,
});

projectRouter.get('/:id/task-requests', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return notFound(res);
  const project = await Project.findOne(scope(req)).lean();
  if (!project) return notFound(res);
  const admin = project.members.some(member => member.user.equals(req.user._id) && member.role === 'admin');
  const filter = { projectId: project._id, ...(admin ? {} : { requester: req.user._id }) };
  const requests = await TaskRequest.find(filter).sort({ createdAt: -1 }).populate('requester', 'name').lean();
  res.json({ success: true, data: { requests: requests.map(publicRequest) } });
});

projectRouter.post('/:id/task-requests', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return notFound(res);
  const project = await Project.exists(scope(req));
  if (!project) return notFound(res);
  const { title, description = '', priority = 'medium', category = 'Personal' } = req.body ?? {};
  if (!text(title, 200) || !title.trim() || !text(description, 2000) ||
      !['low', 'medium', 'high'].includes(priority) || !categories.includes(category) ||
      !Object.keys(req.body ?? {}).every(key => ['title', 'description', 'priority', 'category'].includes(key))) return sendError(res, ...invalidRequest);
  const request = await TaskRequest.create({ projectId: req.params.id, requester: req.user._id,
    title: title.trim(), description: description.trim(), priority, category });
  res.status(201).json({ success: true, data: { request: publicRequest(request) } });
});

projectRouter.patch('/:id/task-requests/:requestId', async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id) || !/^[a-f\d]{24}$/i.test(req.params.requestId)) return notFound(res);
  const result = await Project.db.transaction(async session => {
    const project = await Project.findOne(scope(req)).session(session);
    if (!project) return [404, 'NOT_FOUND', 'Project not found.'];
    if (!project.members.some(member => member.user.equals(req.user._id) && member.role === 'admin')) return forbidden;
    if (!Object.keys(req.body ?? {}).every(key => key === 'status') ||
        !['approved', 'rejected'].includes(req.body?.status)) return invalidRequest;
    const request = await TaskRequest.findOne({ _id: req.params.requestId, projectId: project._id, status: 'pending' }).session(session);
    if (!request) return [404, 'NOT_FOUND', 'Task request not found.'];
    request.status = req.body.status;
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    let task;
    if (request.status === 'approved') {
      task = await new Task(initialTask({ owner: request.requester, projectId: project._id, title: request.title,
        description: request.description, priority: request.priority, category: request.category }, req.user._id)).save({ session });
    }
    await request.save({ session });
    return { request: publicRequest(request), ...(task && { task: publicTask(task) }) };
  });
  if (Array.isArray(result)) return sendError(res, ...result);
  res.json({ success: true, data: result });
});

const changeTask = mutate(async (req, project, admin, session) => {
  const creating = req.method === 'POST';
  const removing = req.method === 'DELETE';
  if (!admin && (creating || removing)) return forbidden;
  if (!removing && !validTask(req.body, req.method, true)) return invalidTask;
  const { assigneeId, ...fields } = removing ? {} : req.body;
  if (assigneeId !== undefined) {
    if (!admin && (!creating || !req.user._id.equals(assigneeId))) return forbidden;
    const member = project.members.find(m => m.user.equals(assigneeId));
    if (!member) return invalidTask;
    fields.owner = member.user;
  }
  const projectId = project._id;
  let task;
  if (creating) {
    task = await new Task(initialTask({ owner: req.user._id, ...fields, projectId }, req.user._id)).save({ session });
  } else {
    const missing = [404, 'NOT_FOUND', 'Task not found.'];
    if (!/^[a-f\d]{24}$/i.test(req.params.taskId)) return missing;
    const filter = { _id: req.params.taskId, projectId };
    task = await Task.findOne(filter).session(session);
    if (!task) return missing;
    if (!admin && !task.owner.equals(req.user._id)) return forbidden;
    if (!admin && !Object.keys(fields).every(key => key === 'status' || key === 'steps')) return forbidden;
    if (removing) await task.deleteOne({ session });
    else task = await Task.findOneAndUpdate(filter, taskChanges(task, fields, req.user._id), {
      session, returnDocument: 'after', runValidators: true, overwriteImmutable: !!fields.owner,
    });
  }
  // Conflict with concurrent roster changes so assignment and removal cannot both succeed.
  await Project.updateOne({ _id: projectId }, { $inc: { __v: 1 } }, { session });
  return removing ? {} : { task: publicTask(task) };
});

projectRouter.post('/:id/tasks', changeTask);
projectRouter.route('/:id/tasks/:taskId').patch(changeTask).delete(changeTask);
