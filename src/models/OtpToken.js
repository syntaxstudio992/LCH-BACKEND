const mongoose = require('mongoose');

const OTP_PURPOSES = Object.freeze([
  'email_verification',
  'password_reset',
  'account_verification',
]);

const otpTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    purpose: {
      type: String,
      enum: OTP_PURPOSES,
      required: true,
    },
    // Stored only in non-production environments for manual DB testing inspection
    otp: {
      type: String,
      default: null,
    },
    otpHash: {
      type: String,
      required: true,
      select: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastSentAt: {
      type: Date,
      default: Date.now,
    },
    resendCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Automatically remove expired OTP records via MongoDB TTL index
otpTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpTokenSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
otpTokenSchema.index({ email: 1, purpose: 1, createdAt: -1 });

const OtpToken = mongoose.model('OtpToken', otpTokenSchema);

module.exports = OtpToken;
module.exports.OTP_PURPOSES = OTP_PURPOSES;
