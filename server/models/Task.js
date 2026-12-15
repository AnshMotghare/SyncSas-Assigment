import mongoose from 'mongoose';
import { categories, priorities, statuses, validDueDate } from '../validators/tasks.js';

const title = { type: String, required: true, trim: true };
const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true, index: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', index: true, sparse: true },
  title,
  description: { type: String, default: '' },
  status: { type: String, enum: statuses, default: 'todo' },
  priority: { type: String, enum: priorities, default: 'medium' },
  category: { type: String, enum: categories, default: 'Personal' },
  // A calendar day is not an instant at UTC midnight.
  dueDate: { type: String, default: null, validate: validDueDate },
  steps: [{ _id: false, title, done: { type: Boolean, default: false } }],
}, { timestamps: true, autoCreate: false, autoIndex: false });

export const Task = mongoose.model('Task', schema);
