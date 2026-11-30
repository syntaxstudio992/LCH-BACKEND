const mongoose = require('mongoose');

const CAREER_APPLICATION_STATUSES = Object.freeze([
  'Pending',
  'Reviewed',
  'Shortlisted',
  'Rejected',
  'Selected',
]);

const careerApplicationSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
    domainId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CareerDomain',
      required: true,
      index: true,
    },
    domainName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    resumeUrl: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    message: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    status: {
      type: String,
      enum: CAREER_APPLICATION_STATUSES,
      default: 'Pending',
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

careerApplicationSchema.index({ domainId: 1, createdAt: -1 });
careerApplicationSchema.index({ status: 1, createdAt: -1 });
careerApplicationSchema.index({ createdAt: -1 });

const CareerApplication = mongoose.model('CareerApplication', careerApplicationSchema);

module.exports = CareerApplication;
module.exports.CAREER_APPLICATION_STATUSES = CAREER_APPLICATION_STATUSES;
