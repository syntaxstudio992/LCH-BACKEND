const User = require('../models/User');
const Client = require('../models/Client');
const Inquiry = require('../models/Inquiry');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const authService = require('../services/auth.service');
const imagekitService = require('../services/imagekit.service');
const { invalidateAuthUser } = require('../utils/cache');
const { recordActivity } = require('../services/audit.service');
const { isFileReferencedElsewhere } = require('./upload.controller');

async function buildFullProfileResponse(userId) {
  const user = await User.findById(userId)
    .select('-passwordHash -refreshTokenHash')
    .populate('clientId', 'code companyName segment industryNote website gstin address contacts status logo')
    .populate('specialistId', 'name verticals skills verificationStatus availability performance photo')
    .lean();

  if (!user || user.isDeleted) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  return {
    ...authService.sanitizeUserOutput(user),
    client: user.clientId && typeof user.clientId === 'object' ? user.clientId : null,
    specialist:
      user.specialistId && typeof user.specialistId === 'object' ? user.specialistId : null,
  };
}

const getOwnProfile = asyncHandler(async (req, res) => {
  const profile = await buildFullProfileResponse(req.user._id);
  return sendSuccess(res, { data: { profile } });
});

const updateOwnProfile = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.user._id, isDeleted: { $ne: true } });
  if (!user) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  if (req.body.phone !== undefined) {
    const normalized = authService.normalizePhone(req.body.phone);
    if (normalized && normalized !== user.phoneNormalized) {
      const phoneInUse = await User.exists({
        _id: { $ne: user._id },
        phoneNormalized: normalized,
        isDeleted: { $ne: true },
      });
      if (phoneInUse) {
        throw new ApiError(409, 'Phone number is already associated with another account', 'PHONE_EXISTS');
      }
    }
    user.phone = req.body.phone;
    user.phoneNormalized = normalized;
  }

  for (const field of [
    'name',
    'bio',
    'designation',
    'dateOfBirth',
    'gender',
    'skills',
    'companyName',
    'country',
    'state',
    'city',
    'address',
    'referralSource',
  ]) {
    if (req.body[field] !== undefined) {
      user[field] = req.body[field];
    }
  }

  if (req.body.socialLinks) {
    user.socialLinks = {
      ...(user.socialLinks?.toObject ? user.socialLinks.toObject() : user.socialLinks || {}),
      ...req.body.socialLinks,
    };
  }

  if (req.body.emergencyContact) {
    user.emergencyContact = {
      ...(user.emergencyContact?.toObject
        ? user.emergencyContact.toObject()
        : user.emergencyContact || {}),
      ...req.body.emergencyContact,
    };
  }

  if (req.body.notificationPreferences) {
    user.notificationPreferences = {
      emailUpdates:
        req.body.notificationPreferences.emailUpdates ??
        user.notificationPreferences?.emailUpdates ??
        true,
      marketingAlerts:
        req.body.notificationPreferences.marketingAlerts ??
        user.notificationPreferences?.marketingAlerts ??
        false,
    };
  }

  const previousAvatarFileId = user.avatar?.fileId || null;

  if (req.file) {
    await imagekitService.replaceFile({
      file: req.file,
      folderKey: 'avatars',
      allowedMimeTypes: IMAGE_MIME_TYPES,
      tags: ['user-avatar', String(user.role)],
      previousFileId: previousAvatarFileId,
      isPreviousReferencedFn: isFileReferencedElsewhere,
      persistFn: async (uploaded) => {
        user.avatar = uploaded;
        user.avatarUrl = uploaded.url;
        await user.save();
      },
    });
  } else {
    if (req.body.removeAvatar && previousAvatarFileId) {
      if (!(await isFileReferencedElsewhere(previousAvatarFileId))) {
        await imagekitService.deleteFile(previousAvatarFileId);
      }
      user.avatar = null;
      user.avatarUrl = null;
    } else if (req.body.removeAvatar) {
      user.avatar = null;
      user.avatarUrl = null;
    }
    await user.save();
  }

  invalidateAuthUser(user._id);

  if (user.clientId) {
    const clientUpdates = {};
    if (req.body.companyName !== undefined) clientUpdates.companyName = req.body.companyName;
    if (req.body.website !== undefined) clientUpdates.website = req.body.website || undefined;
    if (req.body.gstin !== undefined) clientUpdates.gstin = req.body.gstin;
    if (req.body.industryNote !== undefined) clientUpdates.industryNote = req.body.industryNote;

    if (req.body.city !== undefined) clientUpdates['address.city'] = req.body.city;
    if (req.body.state !== undefined) clientUpdates['address.state'] = req.body.state;
    if (req.body.address !== undefined) clientUpdates['address.line1'] = req.body.address;

    if (Object.keys(clientUpdates).length > 0) {
      await Client.findByIdAndUpdate(user.clientId, { $set: clientUpdates });
    }
  }

  await recordActivity({
    actor: user._id,
    action: 'user.profile_updated',
    entityType: 'User',
    entityId: user._id,
    changes: Object.keys(req.body).concat(req.file ? ['avatar'] : []),
    ip: req.ip,
  });

  const profile = await buildFullProfileResponse(user._id);

  return sendSuccess(res, {
    message: 'Profile updated successfully',
    data: { profile },
  });
});

const uploadOwnAvatar = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.user._id, isDeleted: { $ne: true } });
  if (!user) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const previousFileId = user.avatar?.fileId || null;
  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'avatars',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['user-avatar', String(user.role)],
    previousFileId,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      user.avatar = uploaded;
      user.avatarUrl = uploaded.url;
      await user.save();
    },
  });

  invalidateAuthUser(user._id);

  await recordActivity({
    actor: user._id,
    action: 'user.avatar_updated',
    entityType: 'User',
    entityId: user._id,
    changes: { fileId: user.avatar?.fileId },
    ip: req.ip,
  });

  const profile = await buildFullProfileResponse(user._id);
  return sendSuccess(res, {
    message: 'Profile photo updated successfully',
    data: { avatar: profile.avatar, profile },
  });
});

const deleteOwnAvatar = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.user._id, isDeleted: { $ne: true } });
  if (!user) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const previousFileId = user.avatar?.fileId || null;
  user.avatar = null;
  user.avatarUrl = null;
  await user.save();
  invalidateAuthUser(user._id);

  if (previousFileId && !(await isFileReferencedElsewhere(previousFileId))) {
    await imagekitService.deleteFile(previousFileId);
  }

  await recordActivity({
    actor: user._id,
    action: 'user.avatar_deleted',
    entityType: 'User',
    entityId: user._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Profile photo removed successfully',
    data: { profile: await buildFullProfileResponse(user._id) },
  });
});

const listOwnInquiries = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'status', 'code'],
    '-createdAt'
  );

  const filter = {
    isArchived: { $ne: true },
    $or: [
      { submittedBy: req.user._id },
      { email: req.user.email },
      ...(req.user.clientId ? [{ clientId: req.user.clientId }] : []),
    ],
  };

  const [inquiries, total] = await Promise.all([
    Inquiry.find(filter)
      .select('-notes -ip -userAgent')
      .populate('services', 'name vertical slug')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { inquiries },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

module.exports = {
  getOwnProfile,
  updateOwnProfile,
  uploadOwnAvatar,
  deleteOwnAvatar,
  listOwnInquiries,
};
