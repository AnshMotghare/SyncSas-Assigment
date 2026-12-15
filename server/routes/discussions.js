import { Router } from 'express';
import { sendError } from '../middleware/errors.js';
import { Discussion } from '../models/Discussion.js';
import { Project } from '../models/Project.js';

export const discussionRouter = Router({ mergeParams: true });
const missing = res => sendError(res, 404, 'NOT_FOUND', 'Discussion not found.');
const invalid = res => sendError(res, 400, 'BAD_REQUEST', 'Invalid discussion fields.');
const validId = value => /^[a-f\d]{24}$/i.test(value);
const text = (value, max) => typeof value === 'string' && value.length <= max &&
  value.isWellFormed() && !value.includes('\0') && value.trim().length > 0;

discussionRouter.use(async (req, res, next) => {
  const { projectId } = req.params;
  if (Object.keys(req.query).length || (req.method === 'DELETE' &&
      (Array.isArray(req.body) || Object.keys(req.body ?? {}).length))) return invalid(res);
  if (!validId(projectId) || !await Project.exists({ _id: projectId, 'members.user': req.user._id })) return missing(res);
  next();
});

function fields(req, res, next) {
  const reply = req.route.path.includes('/replies');
  const { title, body } = req.body ?? {};
  if (!text(body, 4000) || (!reply && !text(title, 120)) ||
      Object.keys(req.body).length !== (reply ? 1 : 2)) return invalid(res);
  next();
}

function message(item, user) {
  return { id: String(item._id), body: item.body, createdAt: item.createdAt,
    author: item.author?.name ?? 'Former member', mine: user._id.equals(item.author?._id) };
}

function post(item, user) {
  return { ...message(item, user), title: item.title, replies: item.replies.map(reply => message(reply, user)) };
}

discussionRouter.get('/', async (req, res) => {
  const items = await Discussion.find({ projectId: req.params.projectId }).sort({ createdAt: -1, _id: -1 })
    .populate('author replies.author', 'name').lean();
  res.json({ success: true, data: { posts: items.map(item => post(item, req.user)) } });
});

discussionRouter.post('/', fields, async (req, res) => {
  const { title, body } = req.body;
  const item = await Discussion.create({ projectId: req.params.projectId, author: req.user._id, title, body });
  res.status(201).json({ success: true, data: { post: post({ ...item.toObject(), author: req.user }, req.user) } });
});

discussionRouter.param('id', (req, res, next, id) => {
  if (!validId(id)) return missing(res);
  req.thread = { _id: id, projectId: req.params.projectId };
  next();
});

discussionRouter.param('replyId', (req, res, next, id) => {
  if (!validId(id)) return missing(res);
  req.thread.replies = { $elemMatch: { _id: id, author: req.user._id } };
  next();
});

async function update(req, res, changes, status = 200) {
  const item = await Discussion.findOneAndUpdate(req.thread, changes, { returnDocument: 'after', runValidators: true })
    .populate('author replies.author', 'name').lean();
  if (!item) return missing(res);
  res.status(status).json({ success: true, data: { post: post(item, req.user) } });
}

discussionRouter.patch('/:id', fields, (req, res) => {
  req.thread.author = req.user._id;
  return update(req, res, { $set: { title: req.body.title, body: req.body.body } });
});

discussionRouter.delete('/:id', async (req, res) => {
  const result = await Discussion.deleteOne({ ...req.thread, author: req.user._id });
  if (!result.deletedCount) return missing(res);
  res.json({ success: true, data: { post: null } });
});

discussionRouter.post('/:id/replies', fields, (req, res) =>
  update(req, res, { $push: { replies: { author: req.user._id, body: req.body.body } } }, 201));

discussionRouter.patch('/:id/replies/:replyId', fields, (req, res) =>
  update(req, res, { $set: { 'replies.$.body': req.body.body } }));

discussionRouter.delete('/:id/replies/:replyId', (req, res) =>
  update(req, res, { $pull: { replies: { _id: req.params.replyId } } }));
