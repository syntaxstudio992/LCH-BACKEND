const Specialist = require('../models/Specialist');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { ROLES } = require('../constants/roles');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { recordActivity } = require('../services/audit.service');
const { isFileReferencedElsewhere } = require('./upload.controller');

const listSpecialists = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'name', 'verificationStatus'],
    '-createdAt'
  );

  const filter = {};
  if (req.query.verificationStatus) filter.verificationStatus = req.query.verificationStatus;
  if (req.query.vertical) filter.verticals = req.query.vertical;
  if (req.query.availability) filter.availability = req.query.availability;

  const [specialists, total] = await Promise.all([
    Specialist.find(filter)
      .populate('evaluation.evaluatedBy', 'name role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Specialist.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { specialists },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getSpecialist = asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.SPECIALIST) {
    if (!req.user.specialistId || String(req.user.specialistId) !== String(req.params.id)) {
      throw new ApiError(403, 'Specialists can only view their own profile', 'FORBIDDEN');
    }
  }

  const specialist = await Specialist.findById(req.params.id)
    .populate('evaluation.evaluatedBy', 'name role')
    .lean();

  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }
  return sendSuccess(res, { data: { specialist } });
});

const createSpecialist = asyncHandler(async (req, res) => {
  const specialist = await Specialist.create(req.body);
  await recordActivity({
    actor: req.user._id,
    action: 'specialist.created',
    entityType: 'Specialist',
    entityId: specialist._id,
    ip: req.ip,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Specialist registered', data: { specialist } });
});

const updateSpecialist = asyncHandler(async (req, res) => {
  const specialist = await Specialist.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'specialist.updated',
    entityType: 'Specialist',
    entityId: specialist._id,
    changes: req.body,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Specialist updated', data: { specialist } });
});

const evaluateSpecialist = asyncHandler(async (req, res) => {
  const specialist = await Specialist.findById(req.params.id);
  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }

  if (req.body.verificationStatus === 'verified' && req.body.result !== 'pass') {
    throw new ApiError(
      400,
      'A specialist can only be marked verified when evaluation result is pass',
      'EVALUATION_NOT_PASSED'
    );
  }

  specialist.evaluation = {
    method: req.body.method,
    result: req.body.result,
    notes: req.body.notes || '',
    evaluatedBy: req.user._id,
    evaluatedAt: new Date(),
  };
  specialist.verificationStatus = req.body.verificationStatus;
  await specialist.save();

  await recordActivity({
    actor: req.user._id,
    action: 'specialist.evaluated',
    entityType: 'Specialist',
    entityId: specialist._id,
    changes: {
      method: req.body.method,
      result: req.body.result,
      verificationStatus: req.body.verificationStatus,
    },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Specialist evaluation recorded', data: { specialist } });
});

const updateSpecialistPerformance = asyncHandler(async (req, res) => {
  const specialist = await Specialist.findById(req.params.id);
  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }

  if (req.body.projectsCompleted !== undefined) {
    specialist.performance.projectsCompleted = req.body.projectsCompleted;
  }
  if (req.body.avgRating !== undefined) {
    specialist.performance.avgRating = req.body.avgRating;
  }
  if (req.body.onTimePercent !== undefined) {
    specialist.performance.onTimePercent = req.body.onTimePercent;
  }
  await specialist.save();

  await recordActivity({
    actor: req.user._id,
    action: 'specialist.performance_updated',
    entityType: 'Specialist',
    entityId: specialist._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Specialist performance updated', data: { specialist } });
});

const uploadSpecialistPhoto = asyncHandler(async (req, res) => {
  if (
    req.user.role === ROLES.SPECIALIST &&
    (!req.user.specialistId || String(req.user.specialistId) !== String(req.params.id))
  ) {
    throw new ApiError(403, 'Specialists can only update their own profile photo', 'FORBIDDEN');
  }

  const specialist = await Specialist.findById(req.params.id);
  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }

  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'specialists',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['specialist-photo', String(specialist._id)],
    previousFileId: specialist.photo?.fileId || null,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      specialist.photo = uploaded;
      await specialist.save();
    },
  });

  await recordActivity({
    actor: req.user._id,
    action: 'specialist.photo_updated',
    entityType: 'Specialist',
    entityId: specialist._id,
    changes: { fileId: specialist.photo?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Specialist photo updated', data: { specialist } });
});

const deleteSpecialistPhoto = asyncHandler(async (req, res) => {
  if (
    req.user.role === ROLES.SPECIALIST &&
    (!req.user.specialistId || String(req.user.specialistId) !== String(req.params.id))
  ) {
    throw new ApiError(403, 'Specialists can only remove their own profile photo', 'FORBIDDEN');
  }

  const specialist = await Specialist.findById(req.params.id);
  if (!specialist) {
    throw new ApiError(404, 'Specialist not found', 'SPECIALIST_NOT_FOUND');
  }

  const previousFileId = specialist.photo?.fileId || null;
  specialist.photo = null;
  await specialist.save();

  if (previousFileId && !(await isFileReferencedElsewhere(previousFileId))) {
    await imagekitService.deleteFile(previousFileId);
  }

  await recordActivity({
    actor: req.user._id,
    action: 'specialist.photo_deleted',
    entityType: 'Specialist',
    entityId: specialist._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Specialist photo removed', data: { specialist } });
});

module.exports = {
  listSpecialists,
  getSpecialist,
  createSpecialist,
  updateSpecialist,
  evaluateSpecialist,
  updateSpecialistPerformance,
  uploadSpecialistPhoto,
  deleteSpecialistPhoto,
};
