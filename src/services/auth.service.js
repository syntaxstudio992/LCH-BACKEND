const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Client = require('../models/Client');
const OtpToken = require('../models/OtpToken');
const env = require('../config/env');
const { supportsTransactions } = require('../config/db');
const emailService = require('./email.service');
const otpService = require('./otp.service');
const ApiError = require('../utils/ApiError');
const { getNextCode } = require('../utils/codeGenerator');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  generateOpaqueToken,
  hashToken,
  timingSafeCompareHex,
} = require('../utils/tokens');
const { ROLES } = require('../constants/roles');
const { invalidateAuthUser } = require('../utils/cache');
const { recordActivity } = require('./audit.service');

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function isEmailVerificationBypassed() {
  if (process.env.BYPASS_EMAIL_VERIFICATION === 'true') return true;
  if (process.env.BYPASS_EMAIL_VERIFICATION === 'false') return false;
  return Boolean(env.BYPASS_EMAIL_VERIFICATION);
}

function normalizePhone(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') return undefined;
  const cleaned = rawPhone.replace(/[\s\-()]/g, '').trim();
  return cleaned || undefined;
}

function sanitizeUserOutput(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    accountType: user.accountType || 'client',
    accountStatus: user.accountStatus || (user.isActive ? 'active' : 'inactive'),
    emailVerified: Boolean(user.emailVerified),
    clientId: user.clientId || null,
    specialistId: user.specialistId || null,
    companyName: user.companyName || null,
    country: user.country || null,
    state: user.state || null,
    city: user.city || null,
    address: user.address || null,
    referralSource: user.referralSource || null,
    bio: user.bio || null,
    designation: user.designation || null,
    dateOfBirth: user.dateOfBirth || null,
    gender: user.gender || null,
    skills: user.skills || [],
    socialLinks: user.socialLinks || { linkedin: '', github: '', portfolio: '', x: '' },
    emergencyContact: user.emergencyContact || null,
    notificationPreferences: user.notificationPreferences || {
      emailUpdates: true,
      marketingAlerts: false,
    },
    avatar: user.avatar || null,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    avatarUrl: user.avatar?.url || user.avatarUrl || null,
  };
}

async function issueSessionTokens(user) {
  const tokenId = crypto.randomUUID();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, tokenId);

  user.refreshTokenHash = hashToken(refreshToken);
  user.lastLoginAt = new Date();
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  return { accessToken, refreshToken };
}

async function signup({ payload, ip }) {
  const email = payload.email.toLowerCase().trim();
  const phoneNormalized = normalizePhone(payload.phone);

  const duplicateCheck = await User.findOne({
    isDeleted: { $ne: true },
    $or: [{ email }, ...(phoneNormalized ? [{ phoneNormalized }] : [])],
  }).select('email phoneNormalized');

  if (duplicateCheck) {
    if (duplicateCheck.email === email) {
      throw new ApiError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }
    throw new ApiError(409, 'An account with this phone number already exists', 'PHONE_EXISTS');
  }

  // Strictly assign role server-side; never accept privileged roles from public signup
  const assignedAccountType = payload.accountType === 'user' ? 'user' : 'client';
  const assignedRole = assignedAccountType === 'user' ? ROLES.USER : ROLES.CLIENT;
  const bypassVerification = isEmailVerificationBypassed();
  const now = new Date();

  const passwordHash = await bcrypt.hash(payload.password, BCRYPT_ROUNDS);

  const useTx = supportsTransactions();
  let session = null;
  if (useTx) {
    session = await mongoose.startSession();
    session.startTransaction();
  }

  let createdClientId = null;
  let userDoc = null;

  try {
    const opts = session ? { session } : {};

    if (assignedRole === ROLES.CLIENT) {
      const clientCode = await getNextCode('client', 'LCH-C');
      const [client] = await Client.create(
        [
          {
            code: clientCode,
            companyName: payload.companyName || payload.fullName,
            segment: 'other',
            contacts: [
              {
                name: payload.fullName,
                email,
                phone: payload.phone,
                isPrimary: true,
              },
            ],
            address: {
              line1: payload.address || '',
              city: payload.city,
              state: payload.state,
            },
          },
        ],
        opts
      );
      createdClientId = client._id;
    }

    const [createdUser] = await User.create(
      [
        {
          name: payload.fullName,
          email,
          passwordHash,
          phone: payload.phone,
          phoneNormalized,
          role: assignedRole,
          accountType: assignedAccountType,
          accountStatus: bypassVerification ? 'active' : 'pending_verification',
          clientId: createdClientId,
          companyName: payload.companyName || null,
          country: payload.country,
          state: payload.state,
          city: payload.city,
          address: payload.address || null,
          referralSource: payload.referralSource || null,
          isActive: true,
          emailVerified: bypassVerification,
          emailVerifiedAt: bypassVerification ? now : null,
          emailVerificationOtpAttempts: 0,
          emailVerificationResendCount: 0,
        },
      ],
      opts
    );

    userDoc = createdUser;

    if (session) {
      await session.commitTransaction();
    }
  } catch (err) {
    if (session) {
      await session.abortTransaction();
    } else if (createdClientId && !userDoc) {
      await Client.deleteOne({ _id: createdClientId }).catch(() => {});
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession();
    }
  }

  if (!bypassVerification) {
    let issuedOtp = null;
    try {
      issuedOtp = await otpService.issueOtp({
        user: userDoc,
        purpose: 'email_verification',
        enforceCooldown: false,
      });

      await emailService.sendOtpEmail({
        to: userDoc.email,
        name: userDoc.name,
        otp: issuedOtp.otp,
        purpose: 'email_verification',
        expiryMinutes: issuedOtp.expiryMinutes,
        idempotencyKey: `signup-otp-${userDoc._id}-${issuedOtp.otpRecord._id}`,
      });
    } catch (emailErr) {
      await OtpToken.deleteMany({ userId: userDoc._id }).catch(() => {});
      await User.deleteOne({ _id: userDoc._id }).catch(() => {});
      if (createdClientId) {
        await Client.deleteOne({ _id: createdClientId }).catch(() => {});
      }
      throw emailErr;
    }
  }

  await recordActivity({
    actor: userDoc._id,
    action: 'auth.signup',
    entityType: 'User',
    entityId: userDoc._id,
    changes: {
      role: userDoc.role,
      accountType: userDoc.accountType,
      ...(bypassVerification ? { emailVerificationBypassed: true } : {}),
    },
    ip,
  });

  return {
    user: sanitizeUserOutput(userDoc),
  };
}

async function verifyEmail({ email, otp, purpose = 'email_verification', ip }) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({
    email: normalizedEmail,
    isDeleted: { $ne: true },
  });

  if (isEmailVerificationBypassed() && purpose === 'email_verification' && user) {
    let changed = false;
    if (!user.emailVerified) {
      user.emailVerified = true;
      user.emailVerifiedAt = new Date();
      changed = true;
    }
    if (user.accountStatus === 'pending_verification') {
      user.accountStatus = 'active';
      changed = true;
    }
    if (changed) {
      await user.save();
      invalidateAuthUser(user._id);
      await OtpToken.updateMany(
        { userId: user._id, purpose: 'email_verification', consumedAt: null },
        { $set: { consumedAt: new Date(), otp: null } }
      );
    }
    return sanitizeUserOutput(user);
  }

  if (!user || (purpose === 'email_verification' && user.emailVerified)) {
    throw new ApiError(
      400,
      'Invalid or expired verification OTP',
      'INVALID_VERIFICATION_OTP'
    );
  }

  await otpService.verifyOtp({
    userId: user._id,
    email: normalizedEmail,
    purpose,
    otp,
  });

  const isNewlyVerified = !user.emailVerified;
  if (purpose === 'email_verification' || isNewlyVerified) {
    user.emailVerified = true;
    user.emailVerifiedAt = new Date();
  }
  if (user.accountStatus === 'pending_verification') {
    user.accountStatus = 'active';
  }
  await user.save();
  invalidateAuthUser(user._id);

  if (purpose === 'email_verification' && isNewlyVerified) {
    await emailService.sendWelcomeEmail({
      to: user.email,
      name: user.name,
      role: user.role,
    });
  }

  await recordActivity({
    actor: user._id,
    action: 'auth.email_verified',
    entityType: 'User',
    entityId: user._id,
    changes: { purpose },
    ip,
  });

  return sanitizeUserOutput(user);
}

async function resendVerification({ email, purpose = 'email_verification', ip }) {
  if (isEmailVerificationBypassed() && purpose === 'email_verification') {
    return undefined;
  }

  const normalized = email.toLowerCase().trim();
  const user = await User.findOne({
    email: normalized,
    isDeleted: { $ne: true },
  }).select('+emailVerificationResentAt +emailVerificationResendCount');

  if (!user) {
    return undefined;
  }
  if (purpose === 'email_verification' && user.emailVerified) {
    return undefined;
  }
  if (purpose === 'password_reset' && (!user.isActive || user.accountStatus === 'suspended')) {
    return undefined;
  }

  const { otp, otpRecord, expiryMinutes } = await otpService.issueOtp({
    user,
    purpose,
    enforceCooldown: true,
  });

  try {
    await emailService.sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
      purpose,
      expiryMinutes,
      idempotencyKey: `resend-otp-${otpRecord._id}`,
    });
  } catch (emailErr) {
    await OtpToken.deleteOne({ _id: otpRecord._id }).catch(() => {});
    if (purpose === 'email_verification') {
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            emailVerificationResentAt: user.emailVerificationResentAt || null,
          },
          $inc: { emailVerificationResendCount: -1 },
        }
      ).catch(() => {});
    }
    throw emailErr;
  }

  await recordActivity({
    actor: user._id,
    action: 'auth.verification_resent',
    entityType: 'User',
    entityId: user._id,
    changes: { purpose },
    ip,
  });

  return undefined;
}

async function login({ email, password, ip, requiredRole = null }) {
  const user = await User.findOne({
    email: email.toLowerCase().trim(),
    isDeleted: { $ne: true },
  }).select(
    '+passwordHash +refreshTokenHash +failedLoginAttempts +lockUntil'
  );

  if (!user) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new ApiError(
      423,
      'Account temporarily locked due to repeated failed login attempts. Try again later.',
      'ACCOUNT_LOCKED'
    );
  }

  if (!user.passwordHash) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
    if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCK_DURATION_MS);
    }
    await user.save();
    await recordActivity({
      actor: user._id,
      action: requiredRole === ROLES.ADMIN ? 'admin_auth.login_failed' : 'auth.login_failed',
      entityType: 'User',
      entityId: user._id,
      ip,
    });
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  // Enforce dedicated admin portal login boundary without revealing role existence
  if (requiredRole && user.role !== requiredRole) {
    await recordActivity({
      actor: user._id,
      action: 'admin_auth.unauthorized_role_attempt',
      entityType: 'User',
      entityId: user._id,
      ip,
    });
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!user.emailVerified) {
    if (isEmailVerificationBypassed()) {
      user.emailVerified = true;
      user.emailVerifiedAt = user.emailVerifiedAt || new Date();
      if (user.accountStatus === 'pending_verification') {
        user.accountStatus = 'active';
      }
    } else {
      throw new ApiError(
        403,
        'Please verify your email address before signing in',
        'EMAIL_NOT_VERIFIED'
      );
    }
  }

  if (!user.isActive || user.accountStatus === 'inactive' || user.accountStatus === 'suspended') {
    throw new ApiError(
      403,
      'Account is inactive or suspended. Please contact support.',
      'ACCOUNT_INACTIVE'
    );
  }

  const tokens = await issueSessionTokens(user);
  await recordActivity({
    actor: user._id,
    action: requiredRole === ROLES.ADMIN ? 'admin_auth.login' : 'auth.login',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return {
    user: sanitizeUserOutput(user),
    ...tokens,
  };
}

async function refreshSession({ rawRefreshToken, ip, requiredRole = null }) {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token missing', 'UNAUTHORIZED');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch (_err) {
    throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }

  if (decoded.type !== 'refresh' || !decoded.sub) {
    throw new ApiError(401, 'Invalid refresh token payload', 'INVALID_REFRESH_TOKEN');
  }

  const user = await User.findById(decoded.sub).select('+refreshTokenHash');
  if (
    !user ||
    user.isDeleted ||
    !user.isActive ||
    user.accountStatus !== 'active' ||
    (requiredRole && user.role !== requiredRole)
  ) {
    throw new ApiError(401, 'Account inactive or not authorized', 'ACCOUNT_INACTIVE');
  }

  const incomingHash = hashToken(rawRefreshToken);
  if (!user.refreshTokenHash || !timingSafeCompareHex(user.refreshTokenHash, incomingHash)) {
    user.refreshTokenHash = null;
    await user.save();
    invalidateAuthUser(user._id);
    await recordActivity({
      actor: user._id,
      action: 'auth.refresh_reuse_detected',
      entityType: 'User',
      entityId: user._id,
      ip,
    });
    throw new ApiError(401, 'Refresh token revoked or already rotated', 'TOKEN_REUSE_DETECTED');
  }

  const tokens = await issueSessionTokens(user);
  return {
    user: sanitizeUserOutput(user),
    ...tokens,
  };
}

async function logout({ rawRefreshToken, userId, ip }) {
  let targetId = userId;
  if (!targetId && rawRefreshToken) {
    try {
      const decoded = verifyRefreshToken(rawRefreshToken);
      targetId = decoded.sub;
    } catch (_err) {
      targetId = null;
    }
  }
  if (targetId) {
    await User.findByIdAndUpdate(targetId, { $set: { refreshTokenHash: null } });
    invalidateAuthUser(targetId);
    await recordActivity({
      actor: targetId,
      action: 'auth.logout',
      entityType: 'User',
      entityId: targetId,
      ip,
    });
  }
}

async function inviteUser({ payload, actorId, ip }) {
  if (payload.role === ROLES.CLIENT) {
    if (!payload.clientId) {
      throw new ApiError(400, 'clientId is required for client users', 'CLIENT_ID_REQUIRED');
    }
    const clientExists = await Client.exists({ _id: payload.clientId, isDeleted: false });
    if (!clientExists) {
      throw new ApiError(404, 'Referenced client organisation not found', 'CLIENT_NOT_FOUND');
    }
  }

  const existing = await User.findOne({ email: payload.email });
  if (existing) {
    throw new ApiError(409, 'A user with this email already exists', 'EMAIL_EXISTS');
  }

  const rawInviteToken = generateOpaqueToken(32);
  const inviteExpires = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const user = await User.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    phoneNormalized: normalizePhone(payload.phone),
    role: payload.role,
    accountType: payload.role === ROLES.CLIENT ? 'client' : payload.role === ROLES.USER ? 'user' : 'staff',
    accountStatus: 'pending_verification',
    clientId: payload.role === ROLES.CLIENT ? payload.clientId : null,
    specialistId: payload.role === ROLES.SPECIALIST ? payload.specialistId || null : null,
    isActive: false,
    emailVerified: true,
    inviteTokenHash: hashToken(rawInviteToken),
    inviteExpires,
  });

  const inviteUrl = `${env.APP_URL}/accept-invite?token=${rawInviteToken}`;
  try {
    await emailService.sendInviteEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      inviteUrl,
      idempotencyKey: `invite-${user._id}`,
    });
  } catch (emailErr) {
    await User.deleteOne({ _id: user._id }).catch(() => {});
    throw emailErr;
  }

  await recordActivity({
    actor: actorId,
    action: 'user.invited',
    entityType: 'User',
    entityId: user._id,
    changes: { role: user.role, email: user.email },
    ip,
  });

  return {
    user: sanitizeUserOutput(user),
  };
}

async function acceptInvite({ token, password, ip }) {
  const tokenHash = hashToken(token);
  const user = await User.findOne({
    inviteTokenHash: tokenHash,
    inviteExpires: { $gt: new Date() },
  }).select('+inviteTokenHash +inviteExpires +passwordHash');

  if (!user) {
    throw new ApiError(400, 'Invalid or expired invitation token', 'INVALID_INVITE_TOKEN');
  }

  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.isActive = true;
  user.accountStatus = 'active';
  user.emailVerified = true;
  user.emailVerifiedAt = new Date();
  user.inviteTokenHash = null;
  user.inviteExpires = null;
  await user.save();

  await emailService.sendWelcomeEmail({
    to: user.email,
    name: user.name,
    role: user.role,
  });

  await recordActivity({
    actor: user._id,
    action: 'auth.invite_accepted',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return sanitizeUserOutput(user);
}

async function forgotPassword({ email, ip }) {
  const user = await User.findOne({
    email: email.toLowerCase().trim(),
    isActive: true,
    isDeleted: { $ne: true },
    accountStatus: { $ne: 'suspended' },
  });
  if (!user) {
    return undefined;
  }

  const rawToken = generateOpaqueToken(32);
  user.passwordResetTokenHash = hashToken(rawToken);
  user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const { otp, otpRecord, expiryMinutes } = await otpService.issueOtp({
    user,
    purpose: 'password_reset',
    enforceCooldown: false,
  });

  const resetUrl = `${env.APP_URL}/reset-password?token=${rawToken}`;
  await emailService.sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl,
    otp,
    expiryMinutes,
    idempotencyKey: `pw-reset-${otpRecord._id}`,
  });

  await recordActivity({
    actor: user._id,
    action: 'auth.password_reset_requested',
    entityType: 'User',
    entityId: user._id,
    ip,
  });

  return undefined;
}

async function resetPassword({ token, email, otp, password, ip }) {
  let user = null;

  if (token) {
    const tokenHash = hashToken(token);
    user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpires: { $gt: new Date() },
      isActive: true,
      isDeleted: { $ne: true },
    }).select('+passwordResetTokenHash +passwordResetExpires +passwordHash +refreshTokenHash');

    if (!user) {
      throw new ApiError(400, 'Invalid or expired password reset token', 'INVALID_RESET_TOKEN');
    }

    await OtpToken.updateMany(
      { userId: user._id, purpose: 'password_reset', consumedAt: null },
      { $set: { consumedAt: new Date() } }
    );
  } else if (email && otp) {
    user = await User.findOne({
      email: email.toLowerCase().trim(),
      isActive: true,
      isDeleted: { $ne: true },
    }).select('+passwordResetTokenHash +passwordResetExpires +passwordHash +refreshTokenHash');

    if (!user) {
      throw new ApiError(400, 'Invalid or expired password reset OTP', 'INVALID_RESET_OTP');
    }

    await otpService.verifyOtp({
      userId: user._id,
      email: user.email,
      purpose: 'password_reset',
      otp,
    });
  } else {
    throw new ApiError(400, 'Password reset token or email OTP is required', 'INVALID_RESET_REQUEST');
  }

  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.passwordResetTokenHash = null;
  user.passwordResetExpires = null;
  user.refreshTokenHash = null;
  await user.save();
  invalidateAuthUser(user._id);

  await emailService.sendPasswordChangedEmail({
    to: user.email,
    name: user.name,
    changedAt: new Date(),
  });

  await recordActivity({
    actor: user._id,
    action: 'auth.password_reset_completed',
    entityType: 'User',
    entityId: user._id,
    ip,
  });
}

async function changePassword({ userId, currentPassword, newPassword, ip }) {
  const user = await User.findById(userId).select('+passwordHash +refreshTokenHash');
  if (!user || !user.passwordHash) {
    throw new ApiError(404, 'User not found', 'NOT_FOUND');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(401, 'Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.refreshTokenHash = null;
  await user.save();
  invalidateAuthUser(user._id);

  await emailService.sendPasswordChangedEmail({
    to: user.email,
    name: user.name,
    changedAt: new Date(),
  });

  await recordActivity({
    actor: user._id,
    action: 'auth.password_changed',
    entityType: 'User',
    entityId: user._id,
    ip,
  });
}

module.exports = {
  BCRYPT_ROUNDS,
  normalizePhone,
  sanitizeUserOutput,
  signup,
  verifyEmail,
  resendVerification,
  login,
  refreshSession,
  logout,
  inviteUser,
  acceptInvite,
  forgotPassword,
  resetPassword,
  changePassword,
};
