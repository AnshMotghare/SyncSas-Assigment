import mongoose from 'mongoose';
import { categories, priorities } from '../validators/tasks.js';

const schema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', trim: true, maxlength: 2000 },
  priority: { type: String, enum: priorities, default: 'medium' },
  category: { type: String, enum: categories, default: 'Personal' },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
}, { timestamps: true, autoCreate: false, autoIndex: false });

schema.index({ projectId: 1, status: 1, createdAt: -1 });

export const TaskRequest = mongoose.model('TaskRequest', schema);
