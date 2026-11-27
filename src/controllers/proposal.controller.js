const mongoose = require('mongoose');
const Proposal = require('../models/Proposal');
const Project = require('../models/Project');
const Client = require('../models/Client');
const Service = require('../models/Service');
const Inquiry = require('../models/Inquiry');
const User = require('../models/User');
const { supportsTransactions } = require('../config/db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { LCH_DISCLAIMERS, DEFAULT_ECOMMERCE_EXCLUSIONS } = require('../constants/statuses');
const { assertClientAccess } = require('../services/scope.service');
const { recordActivity, notifyUsers } = require('../services/audit.service');
const { generateProposalPdf } = require('../services/pdf.service');

function buildAutoDisclaimersAndExclusions(services, providedExclusions, providedDisclaimers) {
  const verticals = new Set(services.map((s) => s.vertical));
  const exclusions = [...(providedExclusions || [])];
  const disclaimers = [...(providedDisclaimers || [])];

  if (verticals.has('ecommerce') && exclusions.length === 0) {
    exclusions.push(...DEFAULT_ECOMMERCE_EXCLUSIONS);
    for (const s of services) {
      if (s.vertical === 'ecommerce' && Array.isArray(s.defaultExclusions)) {
        for (const ex of s.defaultExclusions) {
          if (!exclusions.includes(ex)) exclusions.push(ex);
        }
      }
    }
  }

  if (
    verticals.has('digital_marketing') &&
    !disclaimers.includes(LCH_DISCLAIMERS.MARKETING_NO_GUARANTEE)
  ) {
    disclaimers.push(LCH_DISCLAIMERS.MARKETING_NO_GUARANTEE);
  }

  if (verticals.has('hr') && !disclaimers.includes(LCH_DISCLAIMERS.HR_COMPLIANCE)) {
    disclaimers.push(LCH_DISCLAIMERS.HR_COMPLIANCE);
  }

  return { exclusions, disclaimers };
}

const listProposals = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'updatedAt', 'status', 'code'],
    '-createdAt'
  );

  const filter = {};
  if (req.user.role === ROLES.CLIENT) {
    filter.clientId = req.user.clientId;
    filter.status = { $ne: 'draft' };
  } else {
    if (req.query.clientId) filter.clientId = req.query.clientId;
    if (req.query.status) filter.status = req.query.status;
  }

  const [proposals, total] = await Promise.all([
    Proposal.find(filter)
      .populate('clientId', 'companyName code')
      .populate('services', 'name vertical slug')
      .populate('pointOfContact', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Proposal.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { proposals },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id)
    .populate('clientId', 'companyName code segment')
    .populate('services', 'name vertical slug')
    .populate('pointOfContact', 'name email role')
    .lean();

  if (!proposal) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }

  assertClientAccess(req.user, proposal.clientId?._id || proposal.clientId);
  if (req.user.role === ROLES.CLIENT && proposal.status === 'draft') {
    throw new ApiError(403, 'Draft proposals are not visible to clients', 'FORBIDDEN');
  }

  return sendSuccess(res, { data: { proposal } });
});

const createProposal = asyncHandler(async (req, res) => {
  const client = await Client.findOne({ _id: req.body.clientId, isDeleted: false });
  if (!client) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }

  const uniqueServiceIds = [...new Set(req.body.services)];
  const services = await Service.find({ _id: { $in: uniqueServiceIds }, isActive: true });
  if (services.length !== uniqueServiceIds.length) {
    throw new ApiError(
      400,
      'Proposals can only target active services',
      'INACTIVE_SERVICE_SELECTED'
    );
  }

  const { exclusions, disclaimers } = buildAutoDisclaimersAndExclusions(
    services,
    req.body.exclusions,
    req.body.disclaimers
  );

  const code = await getNextCode('proposal', 'LCH-PR');
  const proposal = await Proposal.create({
    ...req.body,
    code,
    services: uniqueServiceIds,
    exclusions,
    disclaimers,
    pointOfContact: req.body.pointOfContact || req.user._id,
    createdBy: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'proposal.created',
    entityType: 'Proposal',
    entityId: proposal._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Proposal created as draft',
    data: { proposal },
  });
});

const updateProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }
  if (proposal.status !== 'draft') {
    throw new ApiError(
      400,
      'Only draft proposals can be modified directly. Create a revision for sent/approved proposals.',
      'PROPOSAL_IMMUTABLE'
    );
  }

  if (req.body.services) {
    const uniqueIds = [...new Set(req.body.services)];
    const active = await Service.find({ _id: { $in: uniqueIds }, isActive: true });
    if (active.length !== uniqueIds.length) {
      throw new ApiError(400, 'One or more services are inactive', 'INACTIVE_SERVICE_SELECTED');
    }
    proposal.services = uniqueIds;
  }

  Object.assign(proposal, req.body);
  await proposal.save();

  await recordActivity({
    actor: req.user._id,
    action: 'proposal.updated',
    entityType: 'Proposal',
    entityId: proposal._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Proposal updated', data: { proposal } });
});

const reviseProposal = asyncHandler(async (req, res) => {
  const prev = await Proposal.findById(req.params.id);
  if (!prev) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }
  if (prev.status === 'approved') {
    throw new ApiError(400, 'Approved proposals cannot be revised', 'PROPOSAL_APPROVED');
  }

  const code = await getNextCode('proposal', 'LCH-PR');
  const revised = await Proposal.create({
    code,
    clientId: prev.clientId,
    inquiryId: prev.inquiryId,
    title: req.body.title || prev.title,
    services: prev.services,
    brief: req.body.brief || prev.brief,
    scope: req.body.scope || prev.scope,
    exclusions: req.body.exclusions || prev.exclusions,
    deliverables: req.body.deliverables || prev.deliverables,
    timelineDays: req.body.timelineDays || prev.timelineDays,
    commercials: req.body.commercials || prev.commercials,
    paymentMilestones: req.body.paymentMilestones || prev.paymentMilestones,
    pointOfContact: prev.pointOfContact,
    disclaimers: prev.disclaimers,
    version: prev.version + 1,
    previousVersionId: prev._id,
    status: 'draft',
    createdBy: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'proposal.revised',
    entityType: 'Proposal',
    entityId: revised._id,
    changes: { previousVersionId: prev._id, version: revised.version },
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'New proposal revision created',
    data: { proposal: revised },
  });
});

const sendProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }
  if (proposal.status !== 'draft') {
    throw new ApiError(400, 'Only draft proposals can be sent', 'INVALID_PROPOSAL_STATE');
  }

  proposal.status = 'sent';
  proposal.sentAt = new Date();
  await proposal.save();

  if (proposal.inquiryId) {
    await Inquiry.findByIdAndUpdate(proposal.inquiryId, { $set: { status: 'proposal_sent' } });
  }

  const clientUsers = await User.find({
    clientId: proposal.clientId,
    role: ROLES.CLIENT,
    isActive: true,
  }).select('_id');

  await Promise.all([
    notifyUsers({
      userIds: clientUsers.map((u) => u._id),
      type: 'proposal_sent',
      title: `Proposal Ready: ${proposal.title}`,
      message: `Proposal ${proposal.code} has been shared for your review and approval.`,
      link: `/portal/proposals/${proposal._id}`,
      sendEmail: true,
    }),
    recordActivity({
      actor: req.user._id,
      action: 'proposal.sent',
      entityType: 'Proposal',
      entityId: proposal._id,
      ip: req.ip,
    }),
  ]);

  return sendSuccess(res, { message: 'Proposal sent to client', data: { proposal } });
});

async function executeProposalApproval({ proposal, user, note, ip }) {
  const existingProject = await Project.findOne({ proposalId: proposal._id });
  if (existingProject) {
    throw new ApiError(409, 'A project has already been created for this proposal', 'PROJECT_EXISTS');
  }

  const services = await Service.find({ _id: { $in: proposal.services } }).select('vertical');
  const primaryVertical = services[0]?.vertical || 'it';
  const projectCode = await getNextCode('project', 'LCH-PJ');

  const milestones = (proposal.deliverables || []).map((d, idx) => ({
    title: d.title,
    description: d.description || '',
    acceptanceCriteria: d.acceptanceCriteria || '',
    amount: proposal.paymentMilestones?.[idx]?.amount || 0,
    status: 'pending',
  }));

  const useTx = supportsTransactions();
  let session = null;

  if (useTx) {
    session = await mongoose.startSession();
    session.startTransaction();
  }

  try {
    const opts = session ? { session } : {};

    proposal.status = 'approved';
    proposal.respondedAt = new Date();
    proposal.clientResponseNote = note || '';
    proposal.approvedBy = {
      userId: user._id,
      name: user.name,
      at: new Date(),
      ip,
    };
    await proposal.save(opts);

    const [project] = await Project.create(
      [
        {
          code: projectCode,
          clientId: proposal.clientId,
          proposalId: proposal._id,
          title: proposal.title,
          vertical: primaryVertical,
          description: proposal.brief,
          manager: proposal.pointOfContact,
          milestones,
          status: 'planning',
        },
      ],
      opts
    );

    if (proposal.inquiryId) {
      await Inquiry.findByIdAndUpdate(proposal.inquiryId, { $set: { status: 'won' } }, opts);
    }

    if (session) {
      await session.commitTransaction();
    }

    return { proposal, project };
  } catch (err) {
    if (session) {
      await session.abortTransaction();
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

const respondToProposal = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id);
  if (!proposal) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }

  assertClientAccess(req.user, proposal.clientId);

  if (proposal.status !== 'sent') {
    throw new ApiError(
      400,
      `Cannot respond to a proposal in '${proposal.status}' state`,
      'INVALID_PROPOSAL_STATE'
    );
  }

  const { decision, note } = req.body;

  if (decision === 'approve') {
    const { proposal: updatedProposal, project } = await executeProposalApproval({
      proposal,
      user: req.user,
      note,
      ip: req.ip,
    });

    await Promise.all([
      recordActivity({
        actor: req.user._id,
        action: 'proposal.approved',
        entityType: 'Proposal',
        entityId: updatedProposal._id,
        changes: { projectId: project._id, projectCode: project.code },
        ip: req.ip,
      }),
      notifyUsers({
        userIds: [updatedProposal.pointOfContact, updatedProposal.createdBy],
        type: 'proposal_approved',
        title: `Proposal Approved: ${updatedProposal.code}`,
        message: `${req.user.name} approved ${updatedProposal.title}. Project ${project.code} has been created.`,
        link: `/admin/projects/${project._id}`,
        sendEmail: true,
      }),
    ]);

    return sendSuccess(res, {
      message: 'Proposal approved and project created',
      data: { proposal: updatedProposal, project },
    });
  }

  proposal.status = decision === 'reject' ? 'rejected' : 'revision_requested';
  proposal.respondedAt = new Date();
  proposal.clientResponseNote = note || '';
  await proposal.save();

  await Promise.all([
    recordActivity({
      actor: req.user._id,
      action: `proposal.${proposal.status}`,
      entityType: 'Proposal',
      entityId: proposal._id,
      ip: req.ip,
    }),
    notifyUsers({
      userIds: [proposal.pointOfContact, proposal.createdBy],
      type: `proposal_${proposal.status}`,
      title: `Proposal ${proposal.status.replace('_', ' ')}: ${proposal.code}`,
      message: `${req.user.name} marked proposal ${proposal.code} as ${proposal.status}.`,
      link: `/admin/proposals/${proposal._id}`,
      sendEmail: true,
    }),
  ]);

  return sendSuccess(res, {
    message: `Proposal marked as ${proposal.status}`,
    data: { proposal },
  });
});

const downloadProposalPdf = asyncHandler(async (req, res) => {
  const proposal = await Proposal.findById(req.params.id).lean();
  if (!proposal) {
    throw new ApiError(404, 'Proposal not found', 'PROPOSAL_NOT_FOUND');
  }
  assertClientAccess(req.user, proposal.clientId);
  if (req.user.role === ROLES.CLIENT && proposal.status === 'draft') {
    throw new ApiError(403, 'Draft proposals are not accessible', 'FORBIDDEN');
  }

  const client = await Client.findById(proposal.clientId).select('companyName code').lean();
  const pdfBuffer = await generateProposalPdf(proposal, client);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${proposal.code}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(pdfBuffer);
});

module.exports = {
  listProposals,
  getProposal,
  createProposal,
  updateProposal,
  reviseProposal,
  sendProposal,
  respondToProposal,
  downloadProposalPdf,
};
