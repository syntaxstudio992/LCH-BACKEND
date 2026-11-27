const Service = require('../models/Service');
const Inquiry = require('../models/Inquiry');
const Proposal = require('../models/Proposal');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { recordActivity } = require('../services/audit.service');
const { invalidatePublicCache } = require('../utils/cache');
const { isFileReferencedElsewhere } = require('./upload.controller');

const listAllServices = asyncHandler(async (_req, res) => {
  const services = await Service.find({}).sort({ vertical: 1, displayOrder: 1 }).lean();
  return sendSuccess(res, { data: { services } });
});

const getService = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id).lean();
  if (!service) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }
  return sendSuccess(res, { data: { service } });
});

const createService = asyncHandler(async (req, res) => {
  const service = await Service.create(req.body);
  invalidatePublicCache();
  await recordActivity({
    actor: req.user._id,
    action: 'service.created',
    entityType: 'Service',
    entityId: service._id,
    changes: { name: service.name, isActive: service.isActive },
    ip: req.ip,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Service created', data: { service } });
});

const updateService = asyncHandler(async (req, res) => {
  const service = await Service.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!service) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }
  invalidatePublicCache();
  await recordActivity({
    actor: req.user._id,
    action: 'service.updated',
    entityType: 'Service',
    entityId: service._id,
    changes: req.body,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Service updated', data: { service } });
});

const toggleService = asyncHandler(async (req, res) => {
  const service = await Service.findByIdAndUpdate(
    req.params.id,
    { $set: { isActive: req.body.isActive } },
    { new: true }
  );
  if (!service) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }
  invalidatePublicCache();
  await recordActivity({
    actor: req.user._id,
    action: 'service.toggled',
    entityType: 'Service',
    entityId: service._id,
    changes: { isActive: service.isActive },
    ip: req.ip,
  });
  return sendSuccess(res, {
    message: `Service ${service.isActive ? 'activated' : 'deactivated'}`,
    data: { service },
  });
});

const deleteService = asyncHandler(async (req, res) => {
  const [inUseByInquiry, inUseByProposal] = await Promise.all([
    Inquiry.exists({ services: req.params.id }),
    Proposal.exists({ services: req.params.id }),
  ]);

  if (inUseByInquiry || inUseByProposal) {
    const archived = await Service.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: false } },
      { new: true }
    );
    if (!archived) {
      throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
    }
    invalidatePublicCache();
    await recordActivity({
      actor: req.user._id,
      action: 'service.archived_in_use',
      entityType: 'Service',
      entityId: archived._id,
      ip: req.ip,
    });
    return sendSuccess(res, {
      message: 'Service is linked to existing inquiries/proposals and has been deactivated',
      data: { service: archived },
    });
  }

  const deleted = await Service.findByIdAndDelete(req.params.id);
  if (!deleted) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }
  if (deleted.image?.fileId && !(await isFileReferencedElsewhere(deleted.image.fileId))) {
    await imagekitService.deleteFile(deleted.image.fileId).catch(() => {});
  }
  invalidatePublicCache();
  await recordActivity({
    actor: req.user._id,
    action: 'service.deleted',
    entityType: 'Service',
    entityId: deleted._id,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Service deleted', data: null });
});

const uploadServiceImage = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }

  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'services',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['service-image', String(service.vertical || service.slug)],
    previousFileId: service.image?.fileId || null,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      service.image = uploaded;
      await service.save();
    },
  });

  invalidatePublicCache();

  await recordActivity({
    actor: req.user._id,
    action: 'service.image_updated',
    entityType: 'Service',
    entityId: service._id,
    changes: { fileId: service.image?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Service image updated', data: { service } });
});

const deleteServiceImage = asyncHandler(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) {
    throw new ApiError(404, 'Service not found', 'SERVICE_NOT_FOUND');
  }

  const previousFileId = service.image?.fileId || null;
  service.image = null;
  await service.save();
  invalidatePublicCache();

  if (previousFileId && !(await isFileReferencedElsewhere(previousFileId))) {
    await imagekitService.deleteFile(previousFileId);
  }

  await recordActivity({
    actor: req.user._id,
    action: 'service.image_deleted',
    entityType: 'Service',
    entityId: service._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Service image removed', data: { service } });
});

module.exports = {
  listAllServices,
  getService,
  createService,
  updateService,
  toggleService,
  deleteService,
  uploadServiceImage,
  deleteServiceImage,
};
