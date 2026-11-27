const mongoose = require('mongoose');
const { TASK_TYPES, TASK_STATUSES, PRIORITIES } = require('../constants/statuses');

const commentSchema = new mongoose.Schema(
  {
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const taskSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, default: null },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 3000 },
    type: { type: String, enum: TASK_TYPES, default: 'other' },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    dueDate: { type: Date, default: null },
    attachments: { type: [String], default: [] },
    comments: { type: [commentSchema], default: [] },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

taskSchema.index({ projectId: 1, status: 1 });
taskSchema.index({ assignee: 1, dueDate: 1 });

module.exports = mongoose.model('Task', taskSchema);
