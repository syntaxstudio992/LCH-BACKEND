const MediaAsset = require('../models/MediaAsset');
const User = require('../models/User');
const Client = require('../models/Client');
const Specialist = require('../models/Specialist');
const Service = require('../models/Service');
const SiteSetting = require('../models/SiteSetting');
const Project = require('../models/Project');
const Candidate = require('../models/Candidate');
const ContentCalendarItem = require('../models/ContentCalendarItem');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { ROLES } = require('../constants/roles');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { recordActivity } = require('../services/audit.service');

async function isFileReferencedElsewhere(fileId) {
  const [userRef, clientRef, specRef, svcRef, projRef, candRef, ccRef, siteRef] = await Promise.all([
    User.exists({ 'avatar.fileId': fileId, isDeleted: { $ne: true } }),
    Client.exists({ 'logo.fileId': fileId, isDeleted: false }),
    Specialist.exists({ 'photo.fileId': fileId }),
    Service.exists({ 'image.fileId': fileId }),
    Project.exists({ 'attachments.fileId': fileId, isDeleted: false }),
    Candidate.exists({ 'resumeFile.fileId': fileId, isDeleted: false }),
    ContentCalendarItem.exists({ 'creativeAsset.fileId': fileId }),
    SiteSetting.exists({
      $or: [
        { 'websiteContent.hero.bannerImage.fileId': fileId },
        { 'websiteContent.about.image.fileId': fileId },
        { 'websiteContent.testimonials.avatar.fileId': fileId },
        { 'websiteContent.portfolio.thumbnail.fileId': fileId },
        { 'websiteContent.portfolio.gallery.fileId': fileId },
      ],
    }),
  ]);

  return Boolean(
    userRef || clientRef || specRef || svcRef || projRef || candRef || ccRef || siteRef
  );
}

const getAuthParams = asyncHandler(async (_req, res) => {
  const authParams = imagekitService.getUploadAuthParameters();
  return sendSuccess(res, {
    message: 'ImageKit upload authentication parameters generated',
    data: authParams,
  });
});

const uploadImageAsset = asyncHandler(async (req, res) => {
  const folderKey = req.body?.folder || 'general';
  const category = String(req.body?.category || folderKey).slice(0, 80);

  const uploaded = await imagekitService.uploadFile({
    file: req.file,
    folderKey,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    isPrivateFile: false,
    tags: [category, String(req.user.role)],
  });

  let asset;
  try {
    asset = await MediaAsset.create({
      url: uploaded.url,
      fileId: uploaded.fileId,
      fileName: uploaded.fileName,
      filePath: uploaded.filePath,
      originalName: uploaded.originalName,
      folder: imagekitService.resolveFolder(folderKey),
      category,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      isPrivateFile: false,
      uploadedBy: req.user._id,
    });
  } catch (err) {
    await imagekitService.deleteFile(uploaded.fileId).catch(() => {});
    throw err;
  }

  await recordActivity({
    actor: req.user._id,
    action: 'media.uploaded',
    entityType: 'MediaAsset',
    entityId: asset._id,
    changes: { fileId: asset.fileId, folder: asset.folder },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Image uploaded to ImageKit successfully',
    data: {
      file: asset,
    },
  });
});

const listMediaAssets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, ['createdAt'], '-createdAt');
  const filter = {};
  if (req.user.role !== ROLES.ADMIN) {
    filter.uploadedBy = req.user._id;
  }
  if (req.query.category) {
    filter.category = String(req.query.category);
  }

  const [files, total] = await Promise.all([
    MediaAsset.find(filter).sort('-createdAt').skip(skip).limit(limit).lean(),
    MediaAsset.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { files },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getMediaAsset = asyncHandler(async (req, res) => {
  const asset = await MediaAsset.findOne({ fileId: req.params.fileId }).lean();
  if (asset && req.user.role !== ROLES.ADMIN && String(asset.uploadedBy) !== String(req.user._id)) {
    throw new ApiError(403, 'Access denied to this uploaded file', 'FORBIDDEN');
  }
  if (!asset && req.user.role !== ROLES.ADMIN) {
    throw new ApiError(404, 'Uploaded file not found', 'FILE_NOT_FOUND');
  }

  const remote = await imagekitService.getFileDetails(req.params.fileId);
  const accessUrl = remote.isPrivateFile
    ? imagekitService.getSignedFileUrl(remote.filePath, 300)
    : remote.url;

  return sendSuccess(res, {
    data: {
      file: {
        ...(asset || {}),
        ...remote,
        accessUrl,
      },
    },
  });
});

const deleteMediaAsset = asyncHandler(async (req, res) => {
  const { fileId } = req.params;
  const asset = await MediaAsset.findOne({ fileId });

  if (asset && req.user.role !== ROLES.ADMIN && String(asset.uploadedBy) !== String(req.user._id)) {
    throw new ApiError(403, 'You do not have permission to delete this file', 'FORBIDDEN');
  }
  if (!asset && req.user.role !== ROLES.ADMIN) {
    throw new ApiError(404, 'Uploaded file record not found', 'FILE_NOT_FOUND');
  }

  const stillReferenced = await isFileReferencedElsewhere(fileId);
  if (stillReferenced) {
    throw new ApiError(
      409,
      'This file is currently referenced by an active profile, service, website section, or project',
      'FILE_IN_USE'
    );
  }

  await imagekitService.deleteFile(fileId);
  if (asset) {
    await MediaAsset.deleteOne({ _id: asset._id });
  }

  await recordActivity({
    actor: req.user._id,
    action: 'media.deleted',
    entityType: 'MediaAsset',
    entityId: asset?._id || req.user._id,
    changes: { fileId },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'File deleted from ImageKit', data: null });
});

module.exports = {
  isFileReferencedElsewhere,
  getAuthParams,
  uploadImageAsset,
  listMediaAssets,
  getMediaAsset,
  deleteMediaAsset,
};
