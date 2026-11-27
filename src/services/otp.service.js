const crypto = require('crypto');
const env = require('../config/env');
const OtpToken = require('../models/OtpToken');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { hashToken, timingSafeCompareHex } = require('../utils/tokens');

const OTP_EXPIRY_MINUTES = 5;
const OTP_TTL_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_RESENDS_PER_DAY = 5;

function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Generates and stores a purpose-scoped 6-digit OTP hash in MongoDB.
 * Enforces 60s resend cooldown and daily limits, and invalidates prior active OTPs
 * for the same (userId, purpose). Never returns OTP hashes to callers/clients.
 */
async function issueOtp({ user, purpose = 'email_verification', enforceCooldown = true }) {
  const now = new Date();
  const normalizedEmail = user.email.toLowerCase().trim();

  if (enforceCooldown) {
    const latest = await OtpToken.findOne({
      userId: user._id,
      purpose,
    })
      .sort({ createdAt: -1 })
      .lean();

    const lastSentAt =
      latest?.lastSentAt ||
      (purpose === 'email_verification' ? user.emailVerificationResentAt : null);

    if (lastSentAt) {
      const elapsed = now.getTime() - new Date(lastSentAt).getTime();
      if (elapsed < RESEND_COOLDOWN_MS) {
        throw new ApiError(
          429,
          'Please wait 60 seconds before requesting another verification OTP',
          'VERIFICATION_COOLDOWN'
        );
      }

      const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const recentCount = await OtpToken.countDocuments({
        userId: user._id,
        purpose,
        createdAt: { $gte: dayStart },
      });

      if (recentCount >= MAX_RESENDS_PER_DAY) {
        throw new ApiError(
          429,
          'Maximum daily verification OTP resend limit reached',
          'VERIFICATION_RESEND_LIMIT'
        );
      }
    }
  }

  // Invalidate all previously active unconsumed OTPs for this user and purpose
  await OtpToken.updateMany(
    { userId: user._id, purpose, consumedAt: null },
    { $set: { consumedAt: now, otp: null } }
  );

  const otp = generateNumericOtp();
  const otpHash = hashToken(otp);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const storePlaintextForTesting = env.NODE_ENV !== 'production';

  const otpRecord = await OtpToken.create({
    userId: user._id,
    email: normalizedEmail,
    purpose,
    otp: storePlaintextForTesting ? otp : null,
    otpHash,
    expiresAt,
    attempts: 0,
    lastSentAt: now,
    consumedAt: null,
  });

  if (purpose === 'email_verification') {
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          emailVerificationOtp: storePlaintextForTesting ? otp : null,
          emailVerificationOtpHash: otpHash,
          emailVerificationOtpExpires: expiresAt,
          emailVerificationOtpAttempts: 0,
          emailVerificationResentAt: now,
        },
        $inc: { emailVerificationResendCount: enforceCooldown ? 1 : 0 },
      }
    );
  }

  return {
    otp,
    otpRecord,
    expiresAt,
    expiryMinutes: OTP_EXPIRY_MINUTES,
  };
}

/**
 * Verifies a user-supplied 6-digit OTP for a specific purpose.
 * Enforces expiry, max 5 failed attempts, and atomic single-use consumption.
 */
async function verifyOtp({ userId, email, purpose = 'email_verification', otp }) {
  const now = new Date();
  const normalizedEmail = String(email || '').toLowerCase().trim();

  const tokenDoc = await OtpToken.findOne({
    ...(userId ? { userId } : {}),
    ...(normalizedEmail ? { email: normalizedEmail } : {}),
    purpose,
    consumedAt: null,
  })
    .sort({ createdAt: -1 })
    .select('+otpHash');

  if (!tokenDoc || !tokenDoc.expiresAt || tokenDoc.expiresAt <= now) {
    throw new ApiError(
      400,
      'Invalid or expired verification OTP',
      'INVALID_VERIFICATION_OTP'
    );
  }

  if ((tokenDoc.attempts || 0) >= MAX_OTP_ATTEMPTS) {
    throw new ApiError(
      429,
      'Too many invalid OTP attempts. Please request a new verification OTP.',
      'OTP_MAX_ATTEMPTS'
    );
  }

  const incomingHash = hashToken(String(otp).trim());
  if (!timingSafeCompareHex(tokenDoc.otpHash, incomingHash)) {
    const nextAttempts = (tokenDoc.attempts || 0) + 1;
    const lockOut = nextAttempts >= MAX_OTP_ATTEMPTS;

    await OtpToken.updateOne(
      { _id: tokenDoc._id },
      {
        $set: {
          attempts: nextAttempts,
          ...(lockOut ? { consumedAt: now, otp: null } : {}),
        },
      }
    );

    if (purpose === 'email_verification') {
      await User.updateOne(
        { _id: tokenDoc.userId },
        {
          $set: {
            emailVerificationOtpAttempts: nextAttempts,
            ...(lockOut
              ? {
                  emailVerificationOtp: null,
                  emailVerificationOtpHash: null,
                  emailVerificationOtpExpires: null,
                }
              : {}),
          },
        }
      );
    }

    if (lockOut) {
      throw new ApiError(
        429,
        'Too many invalid OTP attempts. Please request a new verification OTP.',
        'OTP_MAX_ATTEMPTS'
      );
    }

    throw new ApiError(
      400,
      'Invalid or expired verification OTP',
      'INVALID_VERIFICATION_OTP'
    );
  }

  // Atomically consume OTP so concurrent replay cannot succeed twice
  const consumed = await OtpToken.findOneAndUpdate(
    { _id: tokenDoc._id, consumedAt: null },
    { $set: { consumedAt: now, otp: null } },
    { new: true }
  );

  if (!consumed) {
    throw new ApiError(
      400,
      'Invalid or expired verification OTP',
      'INVALID_VERIFICATION_OTP'
    );
  }

  if (purpose === 'email_verification') {
    await User.updateOne(
      { _id: tokenDoc.userId },
      {
        $set: {
          emailVerificationOtp: null,
          emailVerificationOtpHash: null,
          emailVerificationOtpExpires: null,
          emailVerificationOtpAttempts: 0,
        },
      }
    );
  }

  return consumed;
}

module.exports = {
  OTP_EXPIRY_MINUTES,
  OTP_TTL_MS,
  MAX_OTP_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  MAX_RESENDS_PER_DAY,
  generateNumericOtp,
  issueOtp,
  verifyOtp,
};
