const Ticket = require('../models/Ticket');
const Project = require('../models/Project');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { assertClientAccess, shapeTicketForUser } = require('../services/scope.service');
const { recordActivity, notifyUsers } = require('../services/audit.service');

const listTickets = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'priority', 'status'],
    '-createdAt'
  );

  const filter = {};
  if (req.user.role === ROLES.CLIENT) {
    filter.clientId = req.user.clientId;
  } else {
    if (req.query.clientId) filter.clientId = req.query.clientId;
    if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;
  }
  if (req.query.status) filter.status = req.query.status;
  if (req.query.projectId) filter.projectId = req.query.projectId;

  const [docs, total] = await Promise.all([
    Ticket.find(filter)
      .populate('projectId', 'code title')
      .populate('raisedBy', 'name email role')
      .populate('assignedTo', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Ticket.countDocuments(filter),
  ]);

  const tickets = docs.map((d) => shapeTicketForUser(d, req.user));

  return sendSuccess(res, {
    data: { tickets },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id)
    .populate('projectId', 'code title')
    .populate('raisedBy', 'name email role')
    .populate('assignedTo', 'name email role');

  if (!ticket) {
    throw new ApiError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
  }
  assertClientAccess(req.user, ticket.clientId);

  return sendSuccess(res, { data: { ticket: shapeTicketForUser(ticket, req.user) } });
});

const createTicket = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.body.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertClientAccess(req.user, project.clientId);

  const code = await getNextCode('ticket', 'LCH-TK');
  const ticket = await Ticket.create({
    code,
    projectId: project._id,
    clientId: project.clientId,
    raisedBy: req.user._id,
    subject: req.body.subject,
    description: req.body.description,
    priority: req.body.priority,
    assignedTo: project.manager,
  });

  await Promise.all([
    notifyUsers({
      userIds: [project.manager],
      type: 'ticket_created',
      title: `New Support Ticket ${ticket.code}`,
      message: `${ticket.subject} (${ticket.priority}) raised on project ${project.code}.`,
      link: `/admin/tickets/${ticket._id}`,
      sendEmail: true,
    }),
    recordActivity({
      actor: req.user._id,
      action: 'ticket.created',
      entityType: 'Ticket',
      entityId: ticket._id,
      ip: req.ip,
    }),
  ]);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Support ticket created',
    data: { ticket: shapeTicketForUser(ticket, req.user) },
  });
});

const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
  }

  Object.assign(ticket, req.body);
  if (req.body.status === 'resolved' && !ticket.resolvedAt) {
    ticket.resolvedAt = new Date();
  }
  await ticket.save();

  await recordActivity({
    actor: req.user._id,
    action: 'ticket.updated',
    entityType: 'Ticket',
    entityId: ticket._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Ticket updated', data: { ticket } });
});

const replyToTicket = asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) {
    throw new ApiError(404, 'Support ticket not found', 'TICKET_NOT_FOUND');
  }
  assertClientAccess(req.user, ticket.clientId);

  // Clients can never post internal-only notes
  const isInternal = req.user.role === ROLES.CLIENT ? false : Boolean(req.body.internal);

  ticket.replies.push({
    by: req.user._id,
    text: req.body.text,
    internal: isInternal,
    at: new Date(),
  });
  await ticket.save();

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Reply added',
    data: { ticket: shapeTicketForUser(ticket, req.user) },
  });
});

module.exports = {
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  replyToTicket,
};
