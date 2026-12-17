import mongoose from 'mongoose';
import { categories, priorities, statuses, validDueDate } from '../validators/tasks.js';

const title = { type: String, required: true, trim: true };
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true, index: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', index: true, sparse: true },
  title,
  description: { type: String, default: '' },
  status: { type: String, enum: statuses, default: 'todo' },
  completedAt: Date,
  assignments: [{ _id: false, at: Date, by: mongoose.Schema.Types.ObjectId, to: mongoose.Schema.Types.ObjectId }],
  priority: { type: String, enum: priorities, default: 'medium' },
  category: { type: String, enum: categories, default: 'Personal' },
  // A calendar day is not an instant at UTC midnight.
  dueDate: { type: String, default: null, validate: validDueDate },
  steps: [{ _id: false, title, done: { type: Boolean, default: false } }],
}, { timestamps: true, autoCreate: false, autoIndex: false });

export const Task = mongoose.model('Task', schema);

export function initialTask(fields, actor) {
  const now = new Date();
  return { ...fields, ...(fields.status === 'done' && { completedAt: now }),
    ...(fields.projectId && { assignments: [{ at: now, by: actor, to: fields.owner }] }) };
}

export function taskChanges(current, fields, actor) {
  const changes = { $set: { ...fields } };
  const now = new Date();
  if (fields.status && fields.status !== current.status)
    changes.$set.completedAt = fields.status === 'done' ? now : null;
  if (fields.owner && String(fields.owner) !== String(current.owner))
    changes.$push = { assignments: { at: now, by: actor, to: fields.owner } };
  return changes;
}
