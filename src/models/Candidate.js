const mongoose = require('mongoose');
const fileAssetSchema = require('./common/fileAsset.schema');

const candidateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    email: { type: String, lowercase: true, trim: true, maxlength: 180 },
    phone: { type: String, trim: true, maxlength: 30 },
    currentLocation: { type: String, trim: true, maxlength: 150 },
    currentCompany: { type: String, trim: true, maxlength: 180 },
    currentTitle: { type: String, trim: true, maxlength: 150 },
    totalExperienceYears: { type: Number, min: 0, max: 60 },
    currentCTC: { type: Number, min: 0 },
    expectedCTC: { type: Number, min: 0 },
    noticePeriodDays: { type: Number, min: 0, max: 365 },
    skills: { type: [String], default: [] },
    resumeFile: { type: fileAssetSchema, default: null },
    linkedinUrl: { type: String, trim: true, maxlength: 300 },
    source: {
      type: String,
      enum: ['portal', 'linkedin', 'referral', 'database', 'other'],
      default: 'other',
    },
    consent: {
      given: { type: Boolean, required: true, default: false },
      at: { type: Date, default: null },
      method: { type: String, trim: true, maxlength: 120 },
    },
    tags: { type: [String], default: [] },
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

candidateSchema.pre('validate', function checkContactInfo(next) {
  if (!this.isDeleted && !this.email && !this.phone) {
    return next(new Error('Either email or phone is required for a candidate'));
  }
  return next();
});

candidateSchema.index({ name: 'text', skills: 'text', currentTitle: 'text' });
candidateSchema.index({ email: 1 }, { unique: true, sparse: true });
candidateSchema.index({ phone: 1 });
candidateSchema.index({ isDeleted: 1 });

module.exports = mongoose.model('Candidate', candidateSchema);
