const mongoose = require('mongoose');
const { EMPLOYMENT_TYPES, JOB_STATUSES } = require('../constants/statuses');

const jobRequisitionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    department: { type: String, trim: true, maxlength: 120 },
    jobDescription: { type: String, required: true, trim: true, maxlength: 8000 },
    selectionCriteria: {
      type: [String],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one selection criterion is required',
      },
    },
    skills: { type: [String], default: [] },
    experience: {
      minYears: { type: Number, min: 0, default: 0 },
      maxYears: { type: Number, min: 0, default: 0 },
    },
    location: { type: String, required: true, trim: true, maxlength: 150 },
    employmentType: { type: String, enum: EMPLOYMENT_TYPES, required: true, default: 'permanent' },
    compensation: {
      min: { type: Number, required: true, min: 0 },
      max: { type: Number, required: true, min: 0 },
      currency: { type: String, default: 'INR', trim: true, maxlength: 10 },
      period: { type: String, enum: ['annual', 'monthly', 'hourly'], default: 'annual' },
    },
    openings: { type: Number, required: true, min: 1, default: 1 },
    targetCloseDate: { type: Date, required: true },
    recruiter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: JOB_STATUSES, default: 'draft' },
    clientVisible: { type: Boolean, default: true },
  },
  { timestamps: true }
);

jobRequisitionSchema.index({ clientId: 1, status: 1 });
jobRequisitionSchema.index({ recruiter: 1 });

module.exports = mongoose.model('JobRequisition', jobRequisitionSchema);
