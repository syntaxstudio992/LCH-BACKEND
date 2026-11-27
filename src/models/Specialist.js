const mongoose = require('mongoose');
const fileAssetSchema = require('./common/fileAsset.schema');
const {
  VERTICALS,
  SPECIALIST_TYPES,
  EVALUATION_METHODS,
  EVALUATION_RESULTS,
  VERIFICATION_STATUSES,
  AVAILABILITY_STATUSES,
} = require('../constants/statuses');

const specialistSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 180 },
    phone: { type: String, trim: true, maxlength: 30 },
    type: { type: String, enum: SPECIALIST_TYPES, required: true, default: 'freelancer' },
    verticals: {
      type: [{ type: String, enum: VERTICALS }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one vertical is required',
      },
    },
    skills: {
      type: [String],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one skill is required',
      },
    },
    portfolioLinks: { type: [String], default: [] },
    workSamples: { type: [String], default: [] },
    evaluation: {
      method: { type: String, enum: EVALUATION_METHODS },
      result: { type: String, enum: EVALUATION_RESULTS, default: 'pending' },
      notes: { type: String, trim: true, maxlength: 2000 },
      evaluatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      evaluatedAt: { type: Date, default: null },
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'unverified',
    },
    availability: {
      type: String,
      enum: AVAILABILITY_STATUSES,
      default: 'available',
    },
    rateInfo: {
      model: { type: String, trim: true, maxlength: 50 },
      amount: { type: Number, min: 0 },
      currency: { type: String, default: 'INR', trim: true, maxlength: 10 },
    },
    performance: {
      projectsCompleted: { type: Number, min: 0, default: 0 },
      avgRating: { type: Number, min: 0, max: 5, default: 0 },
      onTimePercent: { type: Number, min: 0, max: 100, default: 0 },
    },
    agreementSigned: { type: Boolean, default: false },
    photo: { type: fileAssetSchema, default: null },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

specialistSchema.index({ verificationStatus: 1, verticals: 1 });
specialistSchema.index({ availability: 1 });

module.exports = mongoose.model('Specialist', specialistSchema);
