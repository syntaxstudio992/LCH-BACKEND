const mongoose = require('mongoose');
const {
  SEGMENTS,
  BUDGET_RANGES,
  INQUIRY_SOURCES,
  INQUIRY_STATUSES,
} = require('../constants/statuses');

const inquiryNoteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const inquirySchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 180 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    companyName: { type: String, trim: true, maxlength: 180 },
    segment: { type: String, enum: SEGMENTS, default: 'other' },
    services: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one service must be selected',
      },
    },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    budgetRange: { type: String, enum: BUDGET_RANGES, default: 'undecided' },
    expectedTimeline: { type: String, trim: true, maxlength: 120 },
    location: { type: String, trim: true, maxlength: 150 },
    source: { type: String, enum: INQUIRY_SOURCES, default: 'website' },
    status: { type: String, enum: INQUIRY_STATUSES, default: 'new' },
    lostReason: { type: String, trim: true, maxlength: 500 },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: [inquiryNoteSchema], default: [] },
    consent: { type: Boolean, required: true },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    followUpAt: { type: Date, default: null },
    isArchived: { type: Boolean, default: false },
    ip: { type: String, select: false },
    userAgent: { type: String, select: false },
  },
  { timestamps: true }
);

inquirySchema.index({ status: 1, createdAt: -1 });
inquirySchema.index({ assignedTo: 1 });
inquirySchema.index({ email: 1 });

module.exports = mongoose.model('Inquiry', inquirySchema);
