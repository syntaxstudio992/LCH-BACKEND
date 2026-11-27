const mongoose = require('mongoose');
const { ALL_ROLES, ROLES, ACCOUNT_STATUSES } = require('../constants/roles');
const fileAssetSchema = require('./common/fileAsset.schema');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    passwordHash: { type: String, select: false, default: null },
    phone: { type: String, trim: true, maxlength: 30 },
    phoneNormalized: { type: String, trim: true, maxlength: 20, default: undefined },
    role: { type: String, enum: ALL_ROLES, required: true, default: ROLES.CLIENT },
    accountType: {
      type: String,
      enum: ['client', 'user', 'staff'],
      default: 'client',
    },
    accountStatus: {
      type: String,
      enum: ACCOUNT_STATUSES,
      default: 'active',
    },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    specialistId: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialist', default: null },
    companyName: { type: String, trim: true, maxlength: 180 },
    country: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    city: { type: String, trim: true, maxlength: 100 },
    address: { type: String, trim: true, maxlength: 350 },
    referralSource: { type: String, trim: true, maxlength: 150 },
    bio: { type: String, trim: true, maxlength: 1000 },
    designation: { type: String, trim: true, maxlength: 120 },
    dateOfBirth: { type: Date, default: null },
    gender: {
      type: String,
      enum: ['male', 'female', 'non_binary', 'prefer_not_to_say'],
      default: undefined,
    },
    skills: { type: [String], default: [] },
    socialLinks: {
      linkedin: { type: String, trim: true, maxlength: 300, default: '' },
      github: { type: String, trim: true, maxlength: 300, default: '' },
      portfolio: { type: String, trim: true, maxlength: 300, default: '' },
      x: { type: String, trim: true, maxlength: 300, default: '' },
    },
    emergencyContact: {
      name: { type: String, trim: true, maxlength: 120 },
      phone: { type: String, trim: true, maxlength: 30 },
      relation: { type: String, trim: true, maxlength: 60 },
    },
    notificationPreferences: {
      emailUpdates: { type: Boolean, default: true },
      marketingAlerts: { type: Boolean, default: false },
    },
    avatar: { type: fileAssetSchema, default: null },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: true },
    emailVerifiedAt: { type: Date, default: null },
    emailVerificationOtp: { type: String, select: false, default: null },
    emailVerificationOtpHash: { type: String, select: false, default: null },
    emailVerificationOtpExpires: { type: Date, select: false, default: null },
    emailVerificationOtpAttempts: { type: Number, select: false, default: 0 },
    emailVerificationResentAt: { type: Date, select: false, default: null },
    emailVerificationResendCount: { type: Number, select: false, default: 0 },
    lastLoginAt: { type: Date, default: null },
    refreshTokenHash: { type: String, select: false, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpires: { type: Date, select: false, default: null },
    inviteTokenHash: { type: String, select: false, default: null },
    inviteExpires: { type: Date, select: false, default: null },
    avatarUrl: { type: String, default: null },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, accountStatus: 1 });
userSchema.index({ clientId: 1 });
userSchema.index({ phoneNormalized: 1 }, { unique: true, sparse: true });
userSchema.index({ isDeleted: 1, createdAt: -1 });

module.exports = mongoose.model('User', userSchema);
