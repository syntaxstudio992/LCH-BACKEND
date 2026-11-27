const Inquiry = require('../models/Inquiry');
const Proposal = require('../models/Proposal');
const Project = require('../models/Project');
const Task = require('../models/Task');
const Ticket = require('../models/Ticket');
const Invoice = require('../models/Invoice');
const JobRequisition = require('../models/JobRequisition');
const Application = require('../models/Application');
const Specialist = require('../models/Specialist');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { escapeCsvCell } = require('../utils/sanitize');
const { ROLES } = require('../constants/roles');

const getDashboardSummary = asyncHandler(async (_req, res) => {
  const [
    inquiriesByStatus,
    proposalsByStatus,
    projectsByHealth,
    applicationsByStage,
    specialistsByVerification,
    openJobsCount,
  ] = await Promise.all([
    Inquiry.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Proposal.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Project.aggregate([
      { $match: { isDeleted: false } },
      { $group: { _id: '$health', count: { $sum: 1 } } },
    ]),
    Application.aggregate([{ $group: { _id: '$stage', count: { $sum: 1 } } }]),
    Specialist.aggregate([{ $group: { _id: '$verificationStatus', count: { $sum: 1 } } }]),
    JobRequisition.countDocuments({ status: 'open' }),
  ]);

  return sendSuccess(res, {
    data: {
      inquiriesByStatus,
      proposalsByStatus,
      projectsByHealth,
      applicationsByStage,
      specialistsByVerification,
      openJobsCount,
    },
  });
});

const exportLeadsCsv = asyncHandler(async (_req, res) => {
  const inquiries = await Inquiry.find({})
    .populate('services', 'name')
    .sort('-createdAt')
    .limit(5000)
    .lean();

  const headers = ['Code', 'Name', 'Email', 'Phone', 'Company', 'Segment', 'Status', 'Services', 'CreatedAt'];
  const rows = inquiries.map((inq) => [
    inq.code,
    inq.name,
    inq.email,
    inq.phone,
    inq.companyName || '',
    inq.segment,
    inq.status,
    (inq.services || []).map((s) => s.name).join('; '),
    new Date(inq.createdAt).toISOString(),
  ]);

  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="lch-inquiries.csv"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(csv);
});

const getMyDashboardSummary = asyncHandler(async (req, res) => {
  const unreadNotifications = await Notification.countDocuments({
    userId: req.user._id,
    isRead: false,
  });

  if (req.user.role === ROLES.CLIENT) {
    const clientId = req.user.clientId;
    const [pendingProposals, activeProjects, openTickets, unpaidInvoices, visibleJobs] =
      await Promise.all([
        Proposal.countDocuments({ clientId, status: 'sent' }),
        Project.countDocuments({
          clientId,
          isDeleted: false,
          status: { $in: ['planning', 'in_progress', 'in_review'] },
        }),
        Ticket.countDocuments({ clientId, status: { $in: ['open', 'in_progress', 'waiting_client'] } }),
        Invoice.countDocuments({ clientId, status: { $in: ['sent', 'overdue'] } }),
        JobRequisition.find({ clientId, clientVisible: true }).distinct('_id'),
      ]);

    const shortlistedCandidates = await Application.countDocuments({
      requisitionId: { $in: visibleJobs },
      sharedWithClient: true,
    });

    return sendSuccess(res, {
      data: {
        role: req.user.role,
        unreadNotifications,
        pendingProposals,
        activeProjects,
        openTickets,
        unpaidInvoices,
        shortlistedCandidates,
      },
    });
  }

  if (req.user.role === ROLES.SPECIALIST) {
    const [assignedProjects, openTasks] = await Promise.all([
      Project.countDocuments({ 'team.userId': req.user._id, isDeleted: false }),
      Task.countDocuments({ assignee: req.user._id, status: { $ne: 'done' } }),
    ]);
    return sendSuccess(res, {
      data: {
        role: req.user.role,
        unreadNotifications,
        assignedProjects,
        openTasks,
      },
    });
  }

  const [newInquiries, activeProjects, openJobs, openTickets] = await Promise.all([
    Inquiry.countDocuments({ status: 'new' }),
    Project.countDocuments({ isDeleted: false, status: { $in: ['planning', 'in_progress', 'in_review'] } }),
    JobRequisition.countDocuments({ status: 'open' }),
    Ticket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
  ]);

  return sendSuccess(res, {
    data: {
      role: req.user.role,
      unreadNotifications,
      newInquiries,
      activeProjects,
      openJobs,
      openTickets,
    },
  });
});

module.exports = {
  getDashboardSummary,
  getMyDashboardSummary,
  exportLeadsCsv,
};
