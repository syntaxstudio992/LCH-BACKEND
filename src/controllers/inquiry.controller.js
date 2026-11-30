const Inquiry = require('../models/Inquiry');
const Client = require('../models/Client');
const Service = require('../models/Service');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { invalidateAuthUser } = require('../utils/cache');
const { recordActivity } = require('../services/audit.service');

const listInquiries = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'updatedAt', 'status', 'code'],
    '-createdAt'
  );

  const filter = {};
  if (req.query.includeArchived !== 'true') {
    filter.isArchived = { $ne: true };
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;
  if (req.query.segment) filter.segment = req.query.segment;
  if (req.query.search) {
    const escaped = req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { email: regex }, { companyName: regex }, { code: regex }];
  }

  const [items, total] = await Promise.all([
    Inquiry.find(filter)
      .populate('services', 'name vertical slug')
      .populate('assignedTo', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Inquiry.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { inquiries: items },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getInquiry = asyncHandler(async (req, res) => {
  const inquiry = await Inquiry.findById(req.params.id)
    .populate('services', 'name vertical slug')
    .populate('assignedTo', 'name email role')
    .populate('notes.by', 'name role')
    .lean();

  if (!inquiry) {
    throw new ApiError(404, 'Inquiry not found', 'INQUIRY_NOT_FOUND');
  }
  return sendSuccess(res, { data: { inquiry } });
});

const createInternalInquiry = asyncHandler(async (req, res) => {
  const uniqueIds = [...new Set(req.body.services)];
  const activeServices = await Service.find({ _id: { $in: uniqueIds }, isActive: true }).select('_id');
  if (activeServices.length !== uniqueIds.length) {
    throw new ApiError(400, 'One or more services are invalid or inactive', 'INACTIVE_SERVICE_SELECTED');
  }

  const code = await getNextCode('inquiry', 'LCH-L');
  const inquiry = await Inquiry.create({
    ...req.body,
    code,
    services: uniqueIds,
    assignedTo: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'inquiry.created_internal',
    entityType: 'Inquiry',
    entityId: inquiry._id,
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Lead created', data: { inquiry } });
});

const updateInquiry = asyncHandler(async (req, res) => {
  const inquiry = await Inquiry.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!inquiry) {
    throw new ApiError(404, 'Inquiry not found', 'INQUIRY_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'inquiry.updated',
    entityType: 'Inquiry',
    entityId: inquiry._id,
    changes: req.body,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Inquiry updated', data: { inquiry } });
});

const addInquiryNote = asyncHandler(async (req, res) => {
  const inquiry = await Inquiry.findById(req.params.id);
  if (!inquiry) {
    throw new ApiError(404, 'Inquiry not found', 'INQUIRY_NOT_FOUND');
  }
  inquiry.notes.push({ text: req.body.text, by: req.user._id, at: new Date() });
  await inquiry.save();

  return sendSuccess(res, { statusCode: 201, message: 'Note added', data: { inquiry } });
});

const convertInquiryToClient = asyncHandler(async (req, res) => {
  const inquiry = await Inquiry.findById(req.params.id);
  if (!inquiry) {
    throw new ApiError(404, 'Inquiry not found', 'INQUIRY_NOT_FOUND');
  }
  if (inquiry.clientId) {
    throw new ApiError(409, 'Inquiry has already been converted to a client', 'ALREADY_CONVERTED');
  }

  const clientCode = await getNextCode('client', 'LCH-C');
  const client = await Client.create({
    code: clientCode,
    companyName: req.body.companyName || inquiry.companyName || inquiry.name,
    segment: req.body.segment || inquiry.segment || 'other',
    contacts: [
      {
        name: inquiry.name,
        email: inquiry.email,
        phone: inquiry.phone,
        isPrimary: true,
      },
    ],
    gstin: req.body.gstin,
    website: req.body.website || undefined,
    accountOwner: req.body.accountOwner || inquiry.assignedTo || req.user._id,
    sourceInquiryId: inquiry._id,
  });

  inquiry.clientId = client._id;
  if (inquiry.status === 'new' || inquiry.status === 'contacted') {
    inquiry.status = 'discovery';
  }
  await inquiry.save();

  // Upgrade the submitting user (or matching email user) from role 'user' to 'client'
  const userLookup = inquiry.submittedBy
    ? { _id: inquiry.submittedBy, isDeleted: { $ne: true } }
    : { email: inquiry.email.toLowerCase().trim(), isDeleted: { $ne: true } };
  const linkedUser = await User.findOne(userLookup);
  if (linkedUser && linkedUser.role === ROLES.USER) {
    linkedUser.role = ROLES.CLIENT;
    linkedUser.accountType = 'client';
    linkedUser.clientId = client._id;
    await linkedUser.save();
    invalidateAuthUser(linkedUser._id);
  }

  await recordActivity({
    actor: req.user._id,
    action: 'inquiry.converted_to_client',
    entityType: 'Inquiry',
    entityId: inquiry._id,
    changes: { clientId: client._id, clientCode: client.code },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Inquiry converted to client organisation',
    data: { client, inquiry },
  });
});

const archiveInquiry = asyncHandler(async (req, res) => {
  const inquiry = await Inquiry.findByIdAndUpdate(
    req.params.id,
    { $set: { isArchived: true } },
    { new: true }
  );
  if (!inquiry) {
    throw new ApiError(404, 'Inquiry not found', 'INQUIRY_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'inquiry.archived',
    entityType: 'Inquiry',
    entityId: inquiry._id,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Inquiry archived', data: null });
});

module.exports = {
  listInquiries,
  getInquiry,
  createInternalInquiry,
  updateInquiry,
  addInquiryNote,
  convertInquiryToClient,
  archiveInquiry,
};
