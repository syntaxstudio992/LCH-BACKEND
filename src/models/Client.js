const mongoose = require('mongoose');
const { SEGMENTS } = require('../constants/statuses');
const fileAssetSchema = require('./common/fileAsset.schema');

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 180 },
    phone: { type: String, trim: true, maxlength: 30 },
    designation: { type: String, trim: true, maxlength: 100 },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: true }
);

const clientSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    companyName: { type: String, required: true, trim: true, maxlength: 180 },
    segment: { type: String, enum: SEGMENTS, required: true, default: 'other' },
    industryNote: { type: String, trim: true, maxlength: 500 },
    contacts: {
      type: [contactSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one client contact is required',
      },
    },
    address: {
      line1: { type: String, trim: true, maxlength: 250 },
      city: { type: String, trim: true, maxlength: 100 },
      state: { type: String, trim: true, maxlength: 100 },
      pincode: { type: String, trim: true, maxlength: 20 },
    },
    website: { type: String, trim: true, maxlength: 250 },
    gstin: { type: String, trim: true, uppercase: true, maxlength: 20 },
    logo: { type: fileAssetSchema, default: null },
    accountOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    sourceInquiryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inquiry', default: null },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    notes: { type: String, trim: true, maxlength: 2000 },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

clientSchema.index({ companyName: 'text' });
clientSchema.index({ isDeleted: 1, status: 1 });

module.exports = mongoose.model('Client', clientSchema);
