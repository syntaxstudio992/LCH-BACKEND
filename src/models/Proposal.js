const mongoose = require('mongoose');
const { PROPOSAL_STATUSES, COMMERCIAL_MODELS } = require('../constants/statuses');

const deliverableSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1500 },
    acceptanceCriteria: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: true }
);

const paymentMilestoneSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    percent: { type: Number, min: 0, max: 100 },
    amount: { type: Number, min: 0 },
    dueOn: { type: String, trim: true, maxlength: 150 },
  },
  { _id: true }
);

const proposalSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    inquiryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inquiry', default: null },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    services: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one service is required',
      },
    },
    brief: { type: String, required: true, trim: true, maxlength: 5000 },
    scope: {
      type: [String],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one scope item is required',
      },
    },
    exclusions: { type: [String], default: [] },
    deliverables: {
      type: [deliverableSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one deliverable is required',
      },
    },
    timelineDays: { type: Number, min: 1 },
    commercials: {
      model: { type: String, enum: COMMERCIAL_MODELS, required: true },
      currency: { type: String, default: 'INR', trim: true, maxlength: 10 },
      amount: { type: Number, required: true, min: 0 },
      taxPercent: { type: Number, default: 18, min: 0, max: 100 },
      notes: { type: String, trim: true, maxlength: 1000 },
    },
    paymentMilestones: { type: [paymentMilestoneSchema], default: [] },
    pointOfContact: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    disclaimers: { type: [String], default: [] },
    version: { type: Number, default: 1, min: 1 },
    previousVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Proposal', default: null },
    status: { type: String, enum: PROPOSAL_STATUSES, default: 'draft' },
    sentAt: { type: Date, default: null },
    respondedAt: { type: Date, default: null },
    clientResponseNote: { type: String, trim: true, maxlength: 2000 },
    approvedBy: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      name: { type: String, trim: true },
      at: { type: Date, default: null },
      ip: { type: String },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

proposalSchema.index({ clientId: 1, status: 1 });
proposalSchema.index({ inquiryId: 1 });

module.exports = mongoose.model('Proposal', proposalSchema);
