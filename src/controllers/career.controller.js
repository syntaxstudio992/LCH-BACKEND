const mongoose = require('mongoose');
const CareerDomain = require('../models/CareerDomain');
const { PREDEFINED_CAREER_DOMAINS } = require('../models/CareerDomain');
const CareerApplication = require('../models/CareerApplication');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { recordActivity, notifyAdmins } = require('../services/audit.service');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeDomain(domain) {
  const openingCount = Number(domain.openingCount || 0);
  return {
    _id: domain._id,
    name: domain.name,
    openingCount,
    hasOpenings: openingCount > 0,
    availabilityStatus:
      openingCount === 0
        ? 'Currently having no openings'
        : `${openingCount} opening${openingCount === 1 ? '' : 's'} available`,
    createdAt: domain.createdAt,
    updatedAt: domain.updatedAt,
  };
}

async function ensureDefaultCareerDomains() {
  const existingNames = await CareerDomain.find({
    name: { $in: PREDEFINED_CAREER_DOMAINS },
  }).distinct('name');

  const existingSet = new Set(existingNames.map((n) => n.toLowerCase()));
  const missing = PREDEFINED_CAREER_DOMAINS.filter((name) => !existingSet.has(name.toLowerCase()));

  for (const name of missing) {
    try {
      await CareerDomain.findOneAndUpdate(
        { name },
        { $setOnInsert: { name, openingCount: 0 } },
        { upsert: true, new: true }
      );
    } catch (err) {
      if (err?.code !== 11000) {
        throw err;
      }
    }
  }
}

const listDomains = asyncHandler(async (_req, res) => {
  await ensureDefaultCareerDomains();
  const domains = await CareerDomain.find({}).sort({ createdAt: 1 }).lean();

  const orderMap = new Map(PREDEFINED_CAREER_DOMAINS.map((name, idx) => [name.toLowerCase(), idx]));
  domains.sort((a, b) => {
    const aIdx = orderMap.has(a.name.toLowerCase()) ? orderMap.get(a.name.toLowerCase()) : 999;
    const bIdx = orderMap.has(b.name.toLowerCase()) ? orderMap.get(b.name.toLowerCase()) : 999;
    if (aIdx !== bIdx) return aIdx - bIdx;
    return new Date(a.createdAt) - new Date(b.createdAt);
  });

  return sendSuccess(res, {
    data: {
      domains: domains.map(serializeDomain),
    },
  });
});

const getDomain = asyncHandler(async (req, res) => {
  await ensureDefaultCareerDomains();
  const domain = await CareerDomain.findById(req.params.id).lean();
  if (!domain) {
    throw new ApiError(404, 'Career domain not found', 'CAREER_DOMAIN_NOT_FOUND');
  }

  return sendSuccess(res, {
    data: {
      domain: serializeDomain(domain),
    },
  });
});

const createCustomDomain = asyncHandler(async (req, res) => {
  await ensureDefaultCareerDomains();
  const name = req.body.name.trim();

  const existing = await CareerDomain.findOne({
    name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
  }).lean();
  if (existing) {
    throw new ApiError(409, 'A career domain with this name already exists', 'CAREER_DOMAIN_EXISTS');
  }

  const domain = await CareerDomain.create({
    name,
    openingCount: req.body.openingCount ?? 0,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'career.custom_domain_created',
    entityType: 'CareerDomain',
    entityId: domain._id,
    changes: { name: domain.name, openingCount: domain.openingCount },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Custom career domain added',
    data: {
      domain: serializeDomain(domain),
    },
  });
});

const updateDomainOpeningCount = asyncHandler(async (req, res) => {
  await ensureDefaultCareerDomains();
  const domain = await CareerDomain.findById(req.params.id);
  if (!domain) {
    throw new ApiError(404, 'Career domain not found', 'CAREER_DOMAIN_NOT_FOUND');
  }

  if (req.body.customDomain) {
    if (domain.name.toLowerCase() !== 'other') {
      throw new ApiError(
        400,
        'Custom domains can only be added under the "Other" domain',
        'CUSTOM_DOMAIN_NOT_ALLOWED'
      );
    }

    const customName = req.body.customDomain.trim();
    const duplicate = await CareerDomain.findOne({
      name: new RegExp(`^${escapeRegex(customName)}$`, 'i'),
    }).lean();
    if (duplicate) {
      throw new ApiError(409, 'A career domain with this name already exists', 'CAREER_DOMAIN_EXISTS');
    }

    const customDomainDoc = await CareerDomain.create({
      name: customName,
      openingCount: req.body.openingCount,
    });

    await recordActivity({
      actor: req.user._id,
      action: 'career.custom_domain_created',
      entityType: 'CareerDomain',
      entityId: customDomainDoc._id,
      changes: { name: customDomainDoc.name, openingCount: customDomainDoc.openingCount },
      ip: req.ip,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Custom career domain added under Other',
      data: {
        domain: serializeDomain(customDomainDoc),
      },
    });
  }

  const previousCount = domain.openingCount;
  domain.openingCount = req.body.openingCount;
  await domain.save();

  await recordActivity({
    actor: req.user._id,
    action: 'career.opening_count_updated',
    entityType: 'CareerDomain',
    entityId: domain._id,
    changes: { name: domain.name, previousCount, openingCount: domain.openingCount },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Career domain opening count updated',
    data: {
      domain: serializeDomain(domain),
    },
  });
});

const deleteDomain = asyncHandler(async (req, res) => {
  await ensureDefaultCareerDomains();
  const domain = await CareerDomain.findById(req.params.id);
  if (!domain) {
    throw new ApiError(404, 'Career domain not found', 'CAREER_DOMAIN_NOT_FOUND');
  }

  const isPredefined = PREDEFINED_CAREER_DOMAINS.some(
    (name) => name.toLowerCase() === domain.name.toLowerCase()
  );
  if (isPredefined) {
    throw new ApiError(
      400,
      'Predefined career domains cannot be deleted; set openingCount to 0 instead',
      'PREDEFINED_DOMAIN_PROTECTED'
    );
  }

  await CareerDomain.deleteOne({ _id: domain._id });

  await recordActivity({
    actor: req.user._id,
    action: 'career.domain_deleted',
    entityType: 'CareerDomain',
    entityId: domain._id,
    changes: { name: domain.name },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Career domain deleted',
    data: {
      deletedDomainId: domain._id,
      name: domain.name,
    },
  });
});

const applyForCareer = asyncHandler(async (req, res) => {
  await ensureDefaultCareerDomains();

  let domain = null;
  if (req.body.domainId) {
    domain = await CareerDomain.findById(req.body.domainId).lean();
  } else if (req.body.domain) {
    const rawDomain = req.body.domain.trim();
    if (OBJECT_ID_REGEX.test(rawDomain)) {
      domain = await CareerDomain.findById(rawDomain).lean();
    }
    if (!domain) {
      domain = await CareerDomain.findOne({
        name: new RegExp(`^${escapeRegex(rawDomain)}$`, 'i'),
      }).lean();
    }
  }

  if (!domain) {
    throw new ApiError(404, 'Selected job domain was not found', 'CAREER_DOMAIN_NOT_FOUND');
  }

  const application = await CareerApplication.create({
    fullName: req.body.fullName,
    email: req.body.email,
    phone: req.body.phone,
    domainId: domain._id,
    domainName: domain.name,
    resumeUrl: req.body.resumeUrl || '',
    message: req.body.message || '',
    status: 'Pending',
  });

  await recordActivity({
    action: 'career.application_submitted',
    entityType: 'CareerApplication',
    entityId: application._id,
    changes: { domainId: domain._id, domainName: domain.name },
    ip: req.ip,
  });

  notifyAdmins({
    type: 'career_application_received',
    title: `New Career Application: ${domain.name}`,
    message: `${application.fullName} applied for ${domain.name}.`,
    link: `/career/applications/${application._id}`,
    sendEmail: false,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Job application submitted successfully',
    data: { application },
  });
});

const listApplications = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'updatedAt', 'status', 'fullName', 'domainName'],
    '-createdAt'
  );

  const filter = {};
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const domainFilter = req.query.domainId || req.query.domain;
  if (domainFilter) {
    const trimmed = String(domainFilter).trim();
    if (mongoose.isValidObjectId(trimmed)) {
      filter.domainId = trimmed;
    } else {
      filter.domainName = new RegExp(escapeRegex(trimmed), 'i');
    }
  }

  if (req.query.search) {
    const regex = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter.$or = [{ fullName: regex }, { email: regex }, { phone: regex }];
  }

  const [applications, total] = await Promise.all([
    CareerApplication.find(filter)
      .populate('domainId', 'name openingCount')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    CareerApplication.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { applications },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getApplicationDetail = asyncHandler(async (req, res) => {
  const application = await CareerApplication.findById(req.params.id)
    .populate('domainId', 'name openingCount')
    .lean();

  if (!application) {
    throw new ApiError(404, 'Career application not found', 'CAREER_APPLICATION_NOT_FOUND');
  }

  return sendSuccess(res, {
    data: { application },
  });
});

const updateApplicationStatus = asyncHandler(async (req, res) => {
  const application = await CareerApplication.findById(req.params.id);
  if (!application) {
    throw new ApiError(404, 'Career application not found', 'CAREER_APPLICATION_NOT_FOUND');
  }

  const previousStatus = application.status;
  application.status = req.body.status;
  await application.save();

  await recordActivity({
    actor: req.user._id,
    action: 'career.application_status_updated',
    entityType: 'CareerApplication',
    entityId: application._id,
    changes: { from: previousStatus, to: application.status },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Application status updated',
    data: { application },
  });
});

module.exports = {
  ensureDefaultCareerDomains,
  listDomains,
  getDomain,
  createCustomDomain,
  updateDomainOpeningCount,
  deleteDomain,
  applyForCareer,
  listApplications,
  getApplicationDetail,
  updateApplicationStatus,
};
