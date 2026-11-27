const mongoose = require('mongoose');
const {
  VERTICALS,
  PROJECT_STATUSES,
  PROJECT_HEALTH,
  MILESTONE_STATUSES,
} = require('../constants/statuses');

const milestoneSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1500 },
    acceptanceCriteria: { type: String, trim: true, maxlength: 1000 },
    dueDate: { type: Date, default: null },
    amount: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: MILESTONE_STATUSES, default: 'pending' },
    submittedAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    clientFeedback: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: true }
);

const projectUpdateSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 3000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    visibleToClient: { type: Boolean, default: true },
    attachments: { type: [String], default: [] },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const teamMemberSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    specialistId: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialist', default: null },
    roleOnProject: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { _id: true }
);

const attachmentSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    fileId: { type: String, required: true },
    fileName: { type: String, required: true },
    filePath: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    isPrivateFile: { type: Boolean, default: true },
    label: { type: String, trim: true, maxlength: 150 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const projectSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', default: null },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    vertical: { type: String, enum: VERTICALS, required: true },
    description: { type: String, trim: true, maxlength: 3000 },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    team: { type: [teamMemberSchema], default: [] },
    milestones: {
      type: [milestoneSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one project milestone is required',
      },
    },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, default: null },
    status: { type: String, enum: PROJECT_STATUSES, default: 'planning' },
    health: { type: String, enum: PROJECT_HEALTH, default: 'on_track' },
    updates: { type: [projectUpdateSchema], default: [] },
    attachments: { type: [attachmentSchema], default: [] },
    marketing: {
      goals: { type: String, trim: true, maxlength: 1000 },
      audience: { type: String, trim: true, maxlength: 1000 },
      successMeasures: { type: String, trim: true, maxlength: 1000 },
      monthlyBudget: { type: Number, min: 0 },
      platforms: { type: [String], default: [] },
    },
    handover: {
      notes: { type: String, trim: true, maxlength: 2000 },
      completedAt: { type: Date, default: null },
      acceptedByClient: { type: Boolean, default: false },
      acceptedAt: { type: Date, default: null },
    },
    supportTerms: { type: String, trim: true, maxlength: 1500 },
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, trim: true, maxlength: 2000 },
    },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

projectSchema.index({ clientId: 1, status: 1 });
projectSchema.index({ manager: 1 });
projectSchema.index({ 'team.userId': 1 });
projectSchema.index(
  { proposalId: 1 },
  { unique: true, partialFilterExpression: { proposalId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('Project', projectSchema);
