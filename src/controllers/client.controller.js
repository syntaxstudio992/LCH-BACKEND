const Client = require('../models/Client');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { assertClientAccess } = require('../services/scope.service');
const { recordActivity } = require('../services/audit.service');
const { isFileReferencedElsewhere } = require('./upload.controller');

const listClients = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'companyName', 'code'],
    '-createdAt'
  );

  const filter = { isDeleted: false };
  if (req.user.role === ROLES.CLIENT) {
    filter._id = req.user.clientId;
  } else if (req.query.status) {
    filter.status = req.query.status;
  }

  if (req.query.search) {
    const escaped = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ companyName: regex }, { code: regex }];
  }

  const [clients, total] = await Promise.all([
    Client.find(filter)
      .populate('accountOwner', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Client.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { clients },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getClient = asyncHandler(async (req, res) => {
  assertClientAccess(req.user, req.params.id);

  const client = await Client.findOne({ _id: req.params.id, isDeleted: false })
    .populate('accountOwner', 'name email role')
    .lean();

  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }
  return sendSuccess(res, { data: { client } });
});

const createClient = asyncHandler(async (req, res) => {
  const code = await getNextCode('client', 'LCH-C');
  const client = await Client.create({
    ...req.body,
    code,
    website: req.body.website || undefined,
    accountOwner: req.body.accountOwner || req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'client.created',
    entityType: 'Client',
    entityId: client._id,
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Client created', data: { client } });
});

const updateClient = asyncHandler(async (req, res) => {
  const client = await Client.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }

  await recordActivity({
    actor: req.user._id,
    action: 'client.updated',
    entityType: 'Client',
    entityId: client._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Client updated', data: { client } });
});

const deleteClient = asyncHandler(async (req, res) => {
  const client = await Client.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { isDeleted: true, status: 'inactive' } },
    { new: true }
  );
  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'client.soft_deleted',
    entityType: 'Client',
    entityId: client._id,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Client archived', data: null });
});

const uploadClientLogo = asyncHandler(async (req, res) => {
  const client = await Client.findOne({ _id: req.params.id, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }
  assertClientAccess(req.user, client._id);

  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'clients',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    tags: ['client-logo', String(client.code || client._id)],
    previousFileId: client.logo?.fileId || null,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      client.logo = uploaded;
      await client.save();
    },
  });

  await recordActivity({
    actor: req.user._id,
    action: 'client.logo_updated',
    entityType: 'Client',
    entityId: client._id,
    changes: { fileId: client.logo?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Client logo updated',
    data: { client },
  });
});

const deleteClientLogo = asyncHandler(async (req, res) => {
  const client = await Client.findOne({ _id: req.params.id, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }
  assertClientAccess(req.user, client._id);

  const previousFileId = client.logo?.fileId || null;
  client.logo = null;
  await client.save();

  if (previousFileId && !(await isFileReferencedElsewhere(previousFileId))) {
    await imagekitService.deleteFile(previousFileId);
  }

  await recordActivity({
    actor: req.user._id,
    action: 'client.logo_deleted',
    entityType: 'Client',
    entityId: client._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Client logo removed', data: { client } });
});

module.exports = {
  listClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  uploadClientLogo,
  deleteClientLogo,
};
