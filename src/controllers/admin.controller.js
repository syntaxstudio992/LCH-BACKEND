const env = require('../config/env');
const User = require('../models/User');
const Client = require('../models/Client');
const Inquiry = require('../models/Inquiry');
const Project = require('../models/Project');
const Service = require('../models/Service');
const Invoice = require('../models/Invoice');
const ActivityLog = require('../models/ActivityLog');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const authService = require('../services/auth.service');
const imagekitService = require('../services/imagekit.service');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { getOrCreateSettings } = require('./public.controller');
const { isFileReferencedElsewhere } = require('./upload.controller');
const { invalidateAuthUser, invalidatePublicCache } = require('../utils/cache');
const { recordActivity, notifyUsers } = require('../services/audit.service');

const ADMIN_REFRESH_COOKIE = 'lch_admin_refresh_token';

function getAdminCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/admin/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

// --- Dedicated Admin Auth ---
const adminLogin = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
    requiredRole: ROLES.ADMIN,
  });

  res.cookie(ADMIN_REFRESH_COOKIE, refreshToken, getAdminCookieOptions());

  return sendSuccess(res, {
    message: 'Admin authentication successful',
    data: { user, accessToken },
  });
});

const adminRefresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[ADMIN_REFRESH_COOKIE];
  const { user, accessToken, refreshToken } = await authService.refreshSession({
    rawRefreshToken,
    ip: req.ip,
    requiredRole: ROLES.ADMIN,
  });

  res.cookie(ADMIN_REFRESH_COOKIE, refreshToken, getAdminCookieOptions());

  return sendSuccess(res, {
    message: 'Admin session refreshed',
    data: { user, accessToken },
  });
});

const adminLogout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[ADMIN_REFRESH_COOKIE];
  await authService.logout({
    rawRefreshToken,
    userId: req.user?._id,
    ip: req.ip,
  });

  res.clearCookie(ADMIN_REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/admin/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });

  return sendSuccess(res, { message: 'Admin logged out successfully', data: null });
});

const adminGetMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    data: { user: authService.sanitizeUserOutput(req.user) },
  });
});

const adminChangePassword = asyncHandler(async (req, res) => {
  await authService.changePassword({
    userId: req.user._id,
    currentPassword: req.body.currentPassword,
    newPassword: req.body.newPassword,
    ip: req.ip,
  });

  res.clearCookie(ADMIN_REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/admin/auth',
  });

  return sendSuccess(res, {
    message: 'Admin password updated. Please sign in again.',
    data: null,
  });
});

// --- Admin Dashboard ---
const getAdminDashboard = asyncHandler(async (_req, res) => {
  const [
    userFacet,
    clientsTotal,
    inquiriesByStatus,
    projectsByStatus,
    servicesSummary,
    invoiceAgg,
    recentRegistrations,
    recentActivities,
  ] = await Promise.all([
    User.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $facet: {
          total: [{ $count: 'count' }],
          byRole: [{ $group: { _id: '$role', count: { $sum: 1 } } }],
          byStatus: [{ $group: { _id: '$accountStatus', count: { $sum: 1 } } }],
        },
      },
    ]),
    Client.countDocuments({ isDeleted: { $ne: true } }),
    Inquiry.aggregate([
      { $match: { isArchived: { $ne: true } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Project.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Service.aggregate([{ $group: { _id: '$isActive', count: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: '$total' },
          totalCollected: {
            $sum: {
              $cond: [{ $eq: ['$status', 'paid'] }, '$total', '$amountPaid'],
            },
          },
          overdueAmount: {
            $sum: {
              $cond: [
                { $eq: ['$status', 'overdue'] },
                { $max: [{ $subtract: ['$total', '$amountPaid'] }, 0] },
                0,
              ],
            },
          },
          invoiceCount: { $sum: 1 },
        },
      },
    ]),
    User.find({ isDeleted: { $ne: true } })
      .select('name email role accountType accountStatus emailVerified createdAt')
      .sort('-createdAt')
      .limit(5)
      .lean(),
    ActivityLog.find({})
      .populate('actor', 'name email role')
      .sort('-createdAt')
      .limit(10)
      .lean(),
  ]);

  const userStats = userFacet[0] || { total: [], byRole: [], byStatus: [] };
  const usersTotal = userStats.total[0]?.count || 0;
  const usersByRole = userStats.byRole || [];
  const usersByStatus = userStats.byStatus || [];

  const billing = invoiceAgg[0] || {
    totalBilled: 0,
    totalCollected: 0,
    overdueAmount: 0,
    invoiceCount: 0,
  };
  const pendingAmount = Math.max(
    0,
    Number((billing.totalBilled - billing.totalCollected).toFixed(2))
  );

  return sendSuccess(res, {
    data: {
      users: {
        total: usersTotal,
        byRole: usersByRole,
        byStatus: usersByStatus,
      },
      clients: { total: clientsTotal },
      inquiries: { byStatus: inquiriesByStatus },
      projects: { byStatus: projectsByStatus },
      services: { byActiveState: servicesSummary },
      billing: {
        invoiceCount: billing.invoiceCount,
        totalBilled: billing.totalBilled,
        totalCollected: billing.totalCollected,
        pendingAmount,
        overdueAmount: billing.overdueAmount,
      },
      recentRegistrations,
      recentActivities,
    },
  });
});

// --- User & Account Management ---
const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'name', 'email', 'role', 'accountStatus', 'lastLoginAt'],
    '-createdAt'
  );
  const filter = { isDeleted: { $ne: true } };
  if (req.query.role) filter.role = req.query.role;
  if (req.query.accountStatus) filter.accountStatus = req.query.accountStatus;
  if (req.query.accountType) filter.accountType = req.query.accountType;
  if (req.query.emailVerified !== undefined) {
    filter.emailVerified = req.query.emailVerified === 'true';
  }
  if (req.query.search) {
    const escaped = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { email: regex }, { companyName: regex }, { phone: regex }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('-passwordHash -refreshTokenHash')
      .populate('clientId', 'code companyName status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { users },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getUserDetail = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
    .select('-passwordHash -refreshTokenHash')
    .populate('clientId', 'code companyName segment status contacts')
    .lean();

  if (!user) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }
  invalidateAuthUser(user._id);

  const inquiryFilter = {
    $or: [
      { submittedBy: user._id },
      { email: user.email },
      ...(user.clientId?._id ? [{ clientId: user.clientId._id }] : []),
    ],
  };

  const [inquiries, projects, invoices, activities] = await Promise.all([
    Inquiry.find(inquiryFilter).select('code status createdAt services').sort('-createdAt').limit(10).lean(),
    user.clientId?._id
      ? Project.find({ clientId: user.clientId._id, isDeleted: false })
          .select('code title status health createdAt')
          .sort('-createdAt')
          .limit(10)
          .lean()
      : [],
    user.clientId?._id
      ? Invoice.find({ clientId: user.clientId._id })
          .select('number status total amountPaid dueDate')
          .sort('-createdAt')
          .limit(10)
          .lean()
      : [],
    ActivityLog.find({ actor: user._id }).sort('-createdAt').limit(15).lean(),
  ]);

  return sendSuccess(res, {
    data: {
      user,
      associated: {
        inquiries,
        projects,
        invoices,
        activities,
      },
    },
  });
});

const updateUser = asyncHandler(async (req, res) => {
  if (
    String(req.params.id) === String(req.user._id) &&
    (req.body.isActive === false ||
      req.body.accountStatus === 'inactive' ||
      req.body.accountStatus === 'suspended')
  ) {
    throw new ApiError(400, 'Admin cannot deactivate or suspend their own account', 'SELF_DEACTIVATION');
  }

  const existingUser = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!existingUser) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const updateFields = { ...req.body };
  if (req.body.phone !== undefined) {
    updateFields.phoneNormalized = authService.normalizePhone(req.body.phone);
  }
  if (req.body.clientId) {
    const clientExists = await Client.exists({ _id: req.body.clientId, isDeleted: false });
    if (!clientExists) {
      throw new ApiError(404, 'Referenced client organisation not found', 'CLIENT_NOT_FOUND');
    }
  }
  if (req.body.role === ROLES.CLIENT) {
    if (!req.body.accountType) {
      updateFields.accountType = 'client';
    }
    if (req.body.clientId === undefined && !existingUser.clientId) {
      const clientCode = await getNextCode('client', 'LCH-C');
      const client = await Client.create({
        code: clientCode,
        companyName: req.body.companyName || existingUser.companyName || existingUser.name,
        segment: 'other',
        contacts: [
          {
            name: existingUser.name,
            email: existingUser.email,
            phone: existingUser.phone || undefined,
            isPrimary: true,
          },
        ],
        accountOwner: req.user._id,
      });
      updateFields.clientId = client._id;
    }
  } else if (req.body.role === ROLES.USER && !req.body.accountType) {
    updateFields.accountType = 'user';
  }
  if (
    req.body.isActive === false ||
    req.body.accountStatus === 'inactive' ||
    req.body.accountStatus === 'suspended'
  ) {
    updateFields.refreshTokenHash = null;
    if (req.body.accountStatus === 'suspended' || req.body.accountStatus === 'inactive') {
      updateFields.isActive = false;
    }
  } else if (req.body.accountStatus === 'active') {
    updateFields.isActive = true;
  }

  const user = await User.findOneAndUpdate(
    { _id: req.params.id, isDeleted: { $ne: true } },
    { $set: updateFields },
    { new: true, runValidators: true }
  ).select('-passwordHash -refreshTokenHash');

  invalidateAuthUser(user._id);

  await recordActivity({
    actor: req.user._id,
    action: 'user.updated',
    entityType: 'User',
    entityId: user._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'User updated', data: { user } });
});

const updateUserLifecycleStatus = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!target) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const { action, reason } = req.body;
  if (
    String(target._id) === String(req.user._id) &&
    ['deactivate', 'suspend'].includes(action)
  ) {
    throw new ApiError(400, 'Admin cannot suspend or deactivate their own account', 'SELF_DEACTIVATION');
  }

  if (target.email === env.ADMIN_EMAIL.toLowerCase() && ['deactivate', 'suspend'].includes(action)) {
    throw new ApiError(400, 'Configured Super Admin account cannot be suspended or deactivated', 'PROTECTED_ADMIN');
  }

  if (action === 'activate' || action === 'restore') {
    target.isActive = true;
    target.accountStatus = 'active';
  } else if (action === 'deactivate') {
    target.isActive = false;
    target.accountStatus = 'inactive';
    target.refreshTokenHash = null;
  } else if (action === 'suspend') {
    target.isActive = false;
    target.accountStatus = 'suspended';
    target.refreshTokenHash = null;
  }

  await target.save();
  invalidateAuthUser(target._id);

  await recordActivity({
    actor: req.user._id,
    action: `user.lifecycle_${action}`,
    entityType: 'User',
    entityId: target._id,
    changes: { accountStatus: target.accountStatus, reason: reason || null },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: `User account ${action}d successfully`,
    data: { user: authService.sanitizeUserOutput(target) },
  });
});

const deleteUserSafely = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!target) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }
  if (String(target._id) === String(req.user._id)) {
    throw new ApiError(400, 'Admin cannot delete their own account', 'SELF_DELETION');
  }
  if (target.email === env.ADMIN_EMAIL.toLowerCase()) {
    throw new ApiError(400, 'Configured Super Admin account cannot be deleted', 'PROTECTED_ADMIN');
  }

  const previousAvatarFileId = target.avatar?.fileId || null;

  target.isDeleted = true;
  target.isActive = false;
  target.accountStatus = 'inactive';
  target.refreshTokenHash = null;
  target.email = `deleted.${target._id}@redacted.local`;
  target.phone = undefined;
  target.phoneNormalized = undefined;
  target.avatar = null;
  target.avatarUrl = null;
  target.name = `Deleted User ${String(target._id).slice(-6)}`;
  await target.save();
  invalidateAuthUser(target._id);

  if (previousAvatarFileId && !(await isFileReferencedElsewhere(previousAvatarFileId))) {
    await imagekitService.deleteFile(previousAvatarFileId).catch(() => {});
  }

  await recordActivity({
    actor: req.user._id,
    action: 'user.deleted_safely',
    entityType: 'User',
    entityId: target._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'User account deleted safely', data: null });
});

const uploadUserAvatar = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!target) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const previousFileId = target.avatar?.fileId || null;
  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'avatars',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['user-avatar', String(target.role)],
    previousFileId,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      target.avatar = uploaded;
      target.avatarUrl = uploaded.url;
      await target.save();
    },
  });

  invalidateAuthUser(target._id);

  await recordActivity({
    actor: req.user._id,
    action: 'admin.user_avatar_updated',
    entityType: 'User',
    entityId: target._id,
    changes: { fileId: target.avatar?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'User avatar updated',
    data: { user: authService.sanitizeUserOutput(target) },
  });
});

const deleteUserAvatar = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
  if (!target) {
    throw new ApiError(404, 'User not found', 'USER_NOT_FOUND');
  }

  const previousFileId = target.avatar?.fileId || null;
  target.avatar = null;
  target.avatarUrl = null;
  await target.save();
  invalidateAuthUser(target._id);

  if (previousFileId && !(await isFileReferencedElsewhere(previousFileId))) {
    await imagekitService.deleteFile(previousFileId);
  }

  await recordActivity({
    actor: req.user._id,
    action: 'admin.user_avatar_deleted',
    entityType: 'User',
    entityId: target._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'User avatar removed',
    data: { user: authService.sanitizeUserOutput(target) },
  });
});

// --- Site Settings & Dynamic Website Content ---
const getSettings = asyncHandler(async (_req, res) => {
  const settings = await getOrCreateSettings();
  return sendSuccess(res, { data: { settings } });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();

  if (req.body.publicContact) {
    settings.publicContact = {
      ...settings.publicContact.toObject(),
      ...req.body.publicContact,
    };
  }
  if (req.body.disclaimers) {
    settings.disclaimers = {
      ...settings.disclaimers.toObject(),
      ...req.body.disclaimers,
    };
  }
  if (req.body.seo) {
    settings.seo = {
      ...settings.seo.toObject(),
      ...req.body.seo,
    };
  }

  for (const key of [
    'companyName',
    'tagline',
    'profileStatus',
    'founderName',
    'partnerStatusNote',
  ]) {
    if (req.body[key] !== undefined) {
      settings[key] = req.body[key];
    }
  }

  await settings.save();
  invalidatePublicCache();

  await recordActivity({
    actor: req.user._id,
    action: 'settings.updated',
    entityType: 'SiteSetting',
    entityId: req.user._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Site settings updated', data: { settings } });
});

const getWebsiteContent = asyncHandler(async (_req, res) => {
  const settings = await getOrCreateSettings();
  return sendSuccess(res, { data: { websiteContent: settings.websiteContent } });
});

const updateWebsiteContent = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  const current = settings.websiteContent ? settings.websiteContent.toObject() : {};

  if (req.body.hero) {
    settings.websiteContent.hero = { ...(current.hero || {}), ...req.body.hero };
  }
  if (req.body.about) {
    settings.websiteContent.about = { ...(current.about || {}), ...req.body.about };
  }
  if (req.body.socialLinks) {
    settings.websiteContent.socialLinks = {
      ...(current.socialLinks || {}),
      ...req.body.socialLinks,
    };
  }
  if (req.body.faqs !== undefined) {
    settings.websiteContent.faqs = req.body.faqs;
  }
  if (req.body.testimonials !== undefined) {
    settings.websiteContent.testimonials = req.body.testimonials;
  }
  if (req.body.portfolio !== undefined) {
    settings.websiteContent.portfolio = req.body.portfolio;
  }

  await settings.save();
  invalidatePublicCache();

  await recordActivity({
    actor: req.user._id,
    action: 'website_content.updated',
    entityType: 'SiteSetting',
    entityId: req.user._id,
    changes: Object.keys(req.body),
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Website content updated',
    data: { websiteContent: settings.websiteContent },
  });
});

const uploadWebsiteContentMedia = asyncHandler(async (req, res) => {
  const { section, itemId, mode } = req.body;
  const settings = await getOrCreateSettings();

  if ((section === 'portfolio' || section === 'testimonial') && !itemId) {
    throw new ApiError(
      400,
      `itemId is required when uploading media for website ${section}`,
      'ITEM_ID_REQUIRED'
    );
  }

  let folderKey = section === 'testimonial' ? 'testimonials' : section;
  let previousFileId = null;
  let applyUpload = null;

  if (section === 'hero') {
    previousFileId = settings.websiteContent.hero?.bannerImage?.fileId || null;
    applyUpload = (uploaded) => {
      settings.websiteContent.hero.bannerImage = uploaded;
    };
  } else if (section === 'about') {
    previousFileId = settings.websiteContent.about?.image?.fileId || null;
    applyUpload = (uploaded) => {
      settings.websiteContent.about.image = uploaded;
    };
  } else if (section === 'testimonial') {
    const testimonial = settings.websiteContent.testimonials.id(itemId);
    if (!testimonial) {
      throw new ApiError(404, 'Testimonial item not found', 'TESTIMONIAL_NOT_FOUND');
    }
    previousFileId = testimonial.avatar?.fileId || null;
    applyUpload = (uploaded) => {
      testimonial.avatar = uploaded;
    };
  } else if (section === 'portfolio') {
    folderKey = 'portfolio';
    const item = settings.websiteContent.portfolio.id(itemId);
    if (!item) {
      throw new ApiError(404, 'Portfolio item not found', 'PORTFOLIO_ITEM_NOT_FOUND');
    }
    if (mode === 'gallery') {
      applyUpload = (uploaded) => {
        item.gallery.push(uploaded);
      };
    } else {
      previousFileId = item.thumbnail?.fileId || null;
      applyUpload = (uploaded) => {
        item.thumbnail = uploaded;
      };
    }
  }

  const { uploaded } = await imagekitService.replaceFile({
    file: req.file,
    folderKey,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['website-content', section],
    previousFileId,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploadedFile) => {
      applyUpload(uploadedFile);
      await settings.save();
    },
  });

  invalidatePublicCache();

  await recordActivity({
    actor: req.user._id,
    action: 'website_content.media_uploaded',
    entityType: 'SiteSetting',
    entityId: req.user._id,
    changes: { section, itemId: itemId || null, mode, fileId: uploaded.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Website content media uploaded to ImageKit',
    data: {
      asset: uploaded,
      websiteContent: settings.websiteContent,
    },
  });
});

// --- Notifications & Audit Logs ---
const sendAdminNotification = asyncHandler(async (req, res) => {
  const targetUserIds = new Set(req.body.userIds || []);

  if (req.body.clientId) {
    const clientUsers = await User.find({
      clientId: req.body.clientId,
      isActive: true,
      isDeleted: false,
    }).distinct('_id');
    clientUsers.forEach((id) => targetUserIds.add(String(id)));
  }

  if (req.body.role) {
    const roleUsers = await User.find({
      role: req.body.role,
      isActive: true,
      isDeleted: false,
    }).distinct('_id');
    roleUsers.forEach((id) => targetUserIds.add(String(id)));
  }

  const recipientIds = [...targetUserIds];
  if (recipientIds.length === 0) {
    throw new ApiError(404, 'No active recipient users found for the specified target', 'NO_RECIPIENTS');
  }

  await notifyUsers({
    userIds: recipientIds,
    type: req.body.type,
    title: req.body.title,
    message: req.body.message,
    link: req.body.link || '',
    sendEmail: req.body.sendEmail,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'admin.notification_sent',
    entityType: 'Notification',
    entityId: req.user._id,
    changes: { recipientCount: recipientIds.length, title: req.body.title },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `Notification dispatched to ${recipientIds.length} recipient(s)`,
    data: { recipientCount: recipientIds.length },
  });
});

const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, ['createdAt'], '-createdAt');
  const filter = {};
  if (req.query.entityType) filter.entityType = req.query.entityType;
  if (req.query.actor) filter.actor = req.query.actor;

  const [logs, total] = await Promise.all([
    ActivityLog.find(filter)
      .populate('actor', 'name email role')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { logs },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

module.exports = {
  adminLogin,
  adminRefresh,
  adminLogout,
  adminGetMe,
  adminChangePassword,
  getAdminDashboard,
  listUsers,
  getUserDetail,
  updateUser,
  updateUserLifecycleStatus,
  deleteUserSafely,
  uploadUserAvatar,
  deleteUserAvatar,
  getSettings,
  updateSettings,
  getWebsiteContent,
  updateWebsiteContent,
  uploadWebsiteContentMedia,
  sendAdminNotification,
  listAuditLogs,
};
