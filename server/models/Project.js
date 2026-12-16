import mongoose from 'mongoose';
import { categories } from '../validators/tasks.js';

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: '', trim: true, maxlength: 2000 },
  category: { type: String, required: true, enum: categories },
  invitations: [{
    email: { type: String, required: true },
    role: { type: String, required: true, enum: ['admin', 'member'] },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
    nonce: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    accepted: { type: Boolean, default: false },
    delivery: { type: String, enum: ['pending', 'sent', 'failed', 'unconfirmed'], default: 'pending' },
    deliveryStartedAt: Date,
  }],
  members: [{
    _id: false,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, required: true, enum: ['admin', 'member'] },
  }],
}, { timestamps: true, autoCreate: false, autoIndex: false });
schema.index({ 'members.user': 1, createdAt: -1 });

export const Project = mongoose.model('Project', schema);
