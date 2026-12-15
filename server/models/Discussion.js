import mongoose from 'mongoose';

const message = {
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, maxlength: 4000 },
};
const schema = new mongoose.Schema({
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  ...message,
  replies: [new mongoose.Schema(message, { timestamps: true })],
}, { timestamps: true, autoCreate: false, autoIndex: false });
schema.index({ projectId: 1, createdAt: -1 });

export const Discussion = mongoose.model('Discussion', schema);
