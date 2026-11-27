const Project = require('../models/Project');
const ContentCalendarItem = require('../models/ContentCalendarItem');
const OpsSummary = require('../models/OpsSummary');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { ROLES } = require('../constants/roles');
const { assertProjectAccess } = require('../services/scope.service');
const { recordActivity } = require('../services/audit.service');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { isFileReferencedElsewhere } = require('./upload.controller');

// --- Project Attachments ---
const uploadProjectAttachment = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 150) : '';

  const { uploaded } = await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'projects',
    isPrivateFile: true,
    tags: ['project-attachment', String(project.code || project._id)],
    persistFn: async (uploadedFile) => {
      project.attachments.push({
        ...uploadedFile,
        label,
        uploadedBy: req.user._id,
        uploadedAt: new Date(),
      });
      await project.save();
    },
  });

  const attachment = project.attachments[project.attachments.length - 1];
  await recordActivity({
    actor: req.user._id,
    action: 'project.attachment_uploaded',
    entityType: 'Project',
    entityId: project._id,
    changes: {
      attachmentId: attachment._id,
      originalName: uploaded.originalName,
      fileId: uploaded.fileId,
    },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Project attachment uploaded to ImageKit',
    data: { attachment },
  });
});

const downloadProjectAttachment = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false }).lean();
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const attachment = (project.attachments || []).find(
    (a) => String(a._id) === String(req.params.attachmentId)
  );
  if (!attachment || !attachment.filePath) {
    throw new ApiError(404, 'Attachment not found', 'ATTACHMENT_NOT_FOUND');
  }

  const expiresInSeconds = 300;
  const downloadUrl = imagekitService.getSignedFileUrl(attachment.filePath, expiresInSeconds);

  if (req.query.redirect === 'true') {
    return res.redirect(302, downloadUrl);
  }

  return sendSuccess(res, {
    message: 'Signed attachment download URL generated',
    data: {
      downloadUrl,
      expiresInSeconds,
      attachment: {
        _id: attachment._id,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        fileId: attachment.fileId,
        filePath: attachment.filePath,
      },
    },
  });
});

const deleteProjectAttachment = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const attachment = project.attachments.id(req.params.attachmentId);
  if (!attachment) {
    throw new ApiError(404, 'Attachment not found', 'ATTACHMENT_NOT_FOUND');
  }

  if (
    req.user.role === ROLES.CLIENT &&
    String(attachment.uploadedBy) !== String(req.user._id)
  ) {
    throw new ApiError(403, 'Clients can only delete attachments they uploaded', 'FORBIDDEN');
  }

  const removedFileId = attachment.fileId;
  attachment.deleteOne();
  await project.save();

  if (removedFileId && !(await isFileReferencedElsewhere(removedFileId))) {
    await imagekitService.deleteFile(removedFileId).catch(() => {});
  }

  await recordActivity({
    actor: req.user._id,
    action: 'project.attachment_deleted',
    entityType: 'Project',
    entityId: project._id,
    changes: { attachmentId: req.params.attachmentId, fileId: removedFileId },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Project attachment deleted', data: null });
});

// --- Digital Marketing Content Calendar ---
const listContentCalendar = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false }).lean();
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['scheduledFor', 'createdAt', 'status'],
    'scheduledFor'
  );
  const filter = { projectId: project._id };
  if (req.query.status) filter.status = String(req.query.status);

  const [items, total] = await Promise.all([
    ContentCalendarItem.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    ContentCalendarItem.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { items },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const createContentCalendarItem = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const item = await ContentCalendarItem.create({
    ...req.body,
    creativeUrl: req.body.creativeUrl || undefined,
    projectId: project._id,
    clientId: project.clientId,
    createdBy: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'project.content_item_created',
    entityType: 'ContentCalendarItem',
    entityId: item._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Content calendar item created',
    data: { item },
  });
});

const updateContentCalendarItem = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const item = await ContentCalendarItem.findOne({
    _id: req.params.itemId,
    projectId: project._id,
  });
  if (!item) {
    throw new ApiError(404, 'Content calendar item not found', 'CONTENT_ITEM_NOT_FOUND');
  }

  if (req.user.role === ROLES.CLIENT) {
    if (req.body.status && !['approved', 'changes_requested'].includes(req.body.status)) {
      throw new ApiError(
        403,
        'Clients can only approve or request changes on content items',
        'FORBIDDEN'
      );
    }
    if (req.body.status) item.status = req.body.status;
    if (req.body.clientFeedback !== undefined) item.clientFeedback = req.body.clientFeedback;
  } else {
    Object.assign(item, req.body);
  }
  await item.save();

  return sendSuccess(res, { message: 'Content calendar item updated', data: { item } });
});

const deleteContentCalendarItem = asyncHandler(async (req, res) => {
  const item = await ContentCalendarItem.findOneAndDelete({
    _id: req.params.itemId,
    projectId: req.params.id,
  });
  if (!item) {
    throw new ApiError(404, 'Content calendar item not found', 'CONTENT_ITEM_NOT_FOUND');
  }
  if (item.creativeAsset?.fileId && !(await isFileReferencedElsewhere(item.creativeAsset.fileId))) {
    await imagekitService.deleteFile(item.creativeAsset.fileId).catch(() => {});
  }
  return sendSuccess(res, { message: 'Content calendar item deleted', data: null });
});

const uploadContentCalendarCreative = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const item = await ContentCalendarItem.findOne({
    _id: req.params.itemId,
    projectId: project._id,
  });
  if (!item) {
    throw new ApiError(404, 'Content calendar item not found', 'CONTENT_ITEM_NOT_FOUND');
  }

  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'creatives',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['content-creative', String(project.code || project._id)],
    previousFileId: item.creativeAsset?.fileId || null,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      item.creativeAsset = uploaded;
      item.creativeUrl = uploaded.url;
      await item.save();
    },
  });

  await recordActivity({
    actor: req.user._id,
    action: 'project.content_creative_uploaded',
    entityType: 'ContentCalendarItem',
    entityId: item._id,
    changes: { fileId: item.creativeAsset?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Content creative uploaded to ImageKit',
    data: { item },
  });
});

// --- Marketing & E-commerce Operational Summaries ---
const listOpsReports = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false }).lean();
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const { page, limit, skip } = parsePagination(req.query, ['createdAt'], '-createdAt');
  const filter = { projectId: project._id };
  if (req.user.role === ROLES.CLIENT) {
    filter.visibleToClient = true;
  }
  if (req.query.category) {
    filter.category = String(req.query.category);
  }

  const [reports, total] = await Promise.all([
    OpsSummary.find(filter)
      .populate('createdBy', 'name role')
      .sort('-createdAt')
      .skip(skip)
      .limit(limit)
      .lean(),
    OpsSummary.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { reports },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const createOpsReport = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  const report = await OpsSummary.create({
    ...req.body,
    projectId: project._id,
    clientId: project.clientId,
    createdBy: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'project.ops_report_created',
    entityType: 'OpsSummary',
    entityId: report._id,
    changes: { category: report.category, periodLabel: report.periodLabel },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Operational report added',
    data: { report },
  });
});

module.exports = {
  uploadProjectAttachment,
  downloadProjectAttachment,
  deleteProjectAttachment,
  listContentCalendar,
  createContentCalendarItem,
  updateContentCalendarItem,
  deleteContentCalendarItem,
  uploadContentCalendarCreative,
  listOpsReports,
  createOpsReport,
};
