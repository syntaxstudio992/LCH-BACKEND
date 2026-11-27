const Project = require('../models/Project');
const Client = require('../models/Client');
const Specialist = require('../models/Specialist');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { assertProjectAccess, shapeProjectForUser } = require('../services/scope.service');
const { recordActivity, notifyUsers } = require('../services/audit.service');

const createProject = asyncHandler(async (req, res) => {
  const clientExists = await Client.exists({ _id: req.body.clientId, isDeleted: false });
  if (!clientExists) {
    throw new ApiError(404, 'Client organisation not found', 'CLIENT_NOT_FOUND');
  }

  const managerId = req.body.manager || req.user._id;
  const code = await getNextCode('project', 'LCH-PJ');
  const project = await Project.create({
    ...req.body,
    code,
    proposalId: req.body.proposalId || null,
    manager: managerId,
    milestones: (req.body.milestones || []).map((m) => ({
      ...m,
      status: 'pending',
    })),
  });

  const clientUsers = await User.find({
    clientId: project.clientId,
    role: ROLES.CLIENT,
    isActive: true,
    isDeleted: { $ne: true },
  }).distinct('_id');

  await Promise.all([
    notifyUsers({
      userIds: [...clientUsers, managerId],
      type: 'project_created',
      title: `New Project Created: ${project.code}`,
      message: `Project "${project.title}" (${project.code}) has been created and is ready for execution.`,
      link: `/portal/projects/${project._id}`,
      sendEmail: true,
    }),
    recordActivity({
      actor: req.user._id,
      action: 'project.created',
      entityType: 'Project',
      entityId: project._id,
      ip: req.ip,
    }),
  ]);

  return sendSuccess(res, { statusCode: 201, message: 'Project created', data: { project } });
});

const deleteProject = asyncHandler(async (req, res) => {
  const project = await Project.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { isDeleted: true, status: 'cancelled' } },
    { new: true }
  );
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'project.soft_deleted',
    entityType: 'Project',
    entityId: project._id,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Project archived', data: null });
});

const listProjects = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'updatedAt', 'status', 'code'],
    '-createdAt'
  );

  const filter = { isDeleted: false };
  if (req.user.role === ROLES.CLIENT) {
    filter.clientId = req.user.clientId;
  } else if (req.user.role === ROLES.SPECIALIST) {
    filter['team.userId'] = req.user._id;
  } else if (req.query.clientId) {
    filter.clientId = req.query.clientId;
  }

  if (req.query.status) filter.status = req.query.status;
  if (req.query.vertical) filter.vertical = req.query.vertical;
  if (req.query.health) filter.health = req.query.health;

  const [docs, total] = await Promise.all([
    Project.find(filter)
      .populate('clientId', 'companyName code')
      .populate('manager', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Project.countDocuments(filter),
  ]);

  const projects = docs.map((doc) => shapeProjectForUser(doc, req.user));

  return sendSuccess(res, {
    data: { projects },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getProject = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false })
    .populate('clientId', 'companyName code segment')
    .populate('manager', 'name email role')
    .populate('team.userId', 'name email role')
    .populate('team.specialistId', 'name verificationStatus availability');

  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  return sendSuccess(res, {
    data: { project: shapeProjectForUser(project, req.user) },
  });
});

const updateProject = asyncHandler(async (req, res) => {
  const project = await Project.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  await recordActivity({
    actor: req.user._id,
    action: 'project.updated',
    entityType: 'Project',
    entityId: project._id,
    changes: req.body,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Project updated', data: { project } });
});

const assignTeamMember = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  const targetUser = await User.findById(req.body.userId);
  if (!targetUser || !targetUser.isActive) {
    throw new ApiError(404, 'Assignee user not found or inactive', 'USER_NOT_FOUND');
  }

  const specialistId = req.body.specialistId || targetUser.specialistId;
  if (specialistId) {
    const specialist = await Specialist.findById(specialistId);
    if (!specialist) {
      throw new ApiError(404, 'Specialist record not found', 'SPECIALIST_NOT_FOUND');
    }

    if (specialist.verificationStatus !== 'verified') {
      const canOverride = req.user.role === ROLES.ADMIN && Boolean(req.body.overrideReason);
      if (!canOverride) {
        throw new ApiError(
          400,
          'Specialist must be verified before project assignment (or Admin must provide an overrideReason)',
          'SPECIALIST_NOT_VERIFIED'
        );
      }

      await recordActivity({
        actor: req.user._id,
        action: 'project.specialist_override_assigned',
        entityType: 'Project',
        entityId: project._id,
        changes: {
          specialistId: specialist._id,
          verificationStatus: specialist.verificationStatus,
          overrideReason: req.body.overrideReason,
        },
        ip: req.ip,
      });
    }
  }

  const existingIdx = project.team.findIndex(
    (m) => String(m.userId) === String(req.body.userId)
  );
  if (existingIdx >= 0) {
    project.team[existingIdx].roleOnProject = req.body.roleOnProject;
    project.team[existingIdx].specialistId = specialistId || null;
  } else {
    project.team.push({
      userId: req.body.userId,
      specialistId: specialistId || null,
      roleOnProject: req.body.roleOnProject,
    });
  }

  await project.save();

  await Promise.all([
    notifyUsers({
      userIds: [req.body.userId],
      type: 'project_assigned',
      title: `Assigned to ${project.title}`,
      message: `You have been assigned to project ${project.code} as ${req.body.roleOnProject}.`,
      link: `/admin/projects/${project._id}`,
    }),
    recordActivity({
      actor: req.user._id,
      action: 'project.team_assigned',
      entityType: 'Project',
      entityId: project._id,
      changes: { userId: req.body.userId, roleOnProject: req.body.roleOnProject },
      ip: req.ip,
    }),
  ]);

  return sendSuccess(res, { message: 'Team member assigned', data: { project } });
});

const updateMilestoneStatus = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const milestone = project.milestones.id(req.params.milestoneId);
  if (!milestone) {
    throw new ApiError(404, 'Milestone not found', 'MILESTONE_NOT_FOUND');
  }

  const { status, clientFeedback } = req.body;

  if (req.user.role === ROLES.CLIENT) {
    if (!['approved', 'changes_requested'].includes(status)) {
      throw new ApiError(
        403,
        'Clients can only approve or request changes on submitted milestones',
        'FORBIDDEN'
      );
    }
    if (milestone.status !== 'submitted') {
      throw new ApiError(
        400,
        'Milestone must be submitted for review before client decision',
        'INVALID_MILESTONE_STATE'
      );
    }
    milestone.status = status;
    milestone.clientFeedback = clientFeedback || '';
    if (status === 'approved') milestone.approvedAt = new Date();
  } else {
    milestone.status = status;
    if (status === 'submitted') milestone.submittedAt = new Date();
    if (status === 'approved') milestone.approvedAt = new Date();
    if (clientFeedback !== undefined) milestone.clientFeedback = clientFeedback;
  }

  await project.save();

  if (status === 'submitted') {
    const clientUsers = await User.find({
      clientId: project.clientId,
      role: ROLES.CLIENT,
      isActive: true,
      isDeleted: { $ne: true },
    }).distinct('_id');
    await notifyUsers({
      userIds: clientUsers,
      type: 'milestone_submitted',
      title: `Milestone Ready for Review: ${project.code}`,
      message: `Milestone "${milestone.title}" on project "${project.title}" has been submitted for your review.`,
      link: `/portal/projects/${project._id}`,
      sendEmail: true,
    });
  } else if (status === 'approved' || status === 'changes_requested') {
    await notifyUsers({
      userIds: [project.manager],
      type: `milestone_${status}`,
      title: `Milestone ${status === 'approved' ? 'Approved' : 'Changes Requested'}: ${project.code}`,
      message: `Client updated milestone "${milestone.title}" on "${project.title}" to ${status}.`,
      link: `/admin/projects/${project._id}`,
      sendEmail: true,
    });
  }

  await recordActivity({
    actor: req.user._id,
    action: 'project.milestone_updated',
    entityType: 'Project',
    entityId: project._id,
    changes: { milestoneId: milestone._id, status: milestone.status },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Milestone updated',
    data: { project: shapeProjectForUser(project, req.user) },
  });
});

const addProjectUpdate = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  const visibleToClient = req.user.role === ROLES.CLIENT ? true : req.body.visibleToClient;
  project.updates.push({
    text: req.body.text,
    by: req.user._id,
    visibleToClient,
    attachments: req.body.attachments || [],
    at: new Date(),
  });
  await project.save();

  if (visibleToClient) {
    if (req.user.role === ROLES.CLIENT) {
      await notifyUsers({
        userIds: [project.manager],
        type: 'project_update',
        title: `Client Update on ${project.code}`,
        message: `${req.user.name} posted an update on "${project.title}": ${req.body.text.slice(0, 200)}`,
        link: `/admin/projects/${project._id}`,
        sendEmail: true,
      });
    } else {
      const clientUsers = await User.find({
        clientId: project.clientId,
        role: ROLES.CLIENT,
        isActive: true,
        isDeleted: { $ne: true },
      }).distinct('_id');
      await notifyUsers({
        userIds: clientUsers,
        type: 'project_update',
        title: `Project Update: ${project.code}`,
        message: `New progress update on "${project.title}": ${req.body.text.slice(0, 200)}`,
        link: `/portal/projects/${project._id}`,
        sendEmail: true,
      });
    }
  }

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Project update posted',
    data: { project: shapeProjectForUser(project, req.user) },
  });
});

const completeHandover = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  project.handover = {
    notes: req.body.notes,
    completedAt: new Date(),
    acceptedByClient: false,
    acceptedAt: null,
  };
  project.status = 'completed';
  await project.save();

  const clientUsers = await User.find({
    clientId: project.clientId,
    role: ROLES.CLIENT,
    isActive: true,
  }).select('_id');

  await Promise.all([
    notifyUsers({
      userIds: clientUsers.map((u) => u._id),
      type: 'project_handover',
      title: `Handover Ready: ${project.code}`,
      message: `Project ${project.title} has been marked completed and ready for handover acceptance.`,
      link: `/portal/projects/${project._id}`,
      sendEmail: true,
    }),
    recordActivity({
      actor: req.user._id,
      action: 'project.handover_completed',
      entityType: 'Project',
      entityId: project._id,
      ip: req.ip,
    }),
  ]);

  return sendSuccess(res, { message: 'Project handover recorded', data: { project } });
});

const submitClientFeedback = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  assertProjectAccess(req.user, project);

  project.feedback = {
    rating: req.body.rating,
    comment: req.body.comment || '',
  };

  if (req.body.acceptHandover) {
    if (!project.handover || !project.handover.completedAt) {
      throw new ApiError(400, 'Handover has not been initiated yet', 'HANDOVER_NOT_READY');
    }
    project.handover.acceptedByClient = true;
    project.handover.acceptedAt = new Date();
    project.status = 'closed';

    const specialistIds = (project.team || [])
      .map((m) => m.specialistId)
      .filter(Boolean);
    if (specialistIds.length > 0) {
      await Specialist.updateMany(
        { _id: { $in: specialistIds } },
        { $inc: { 'performance.projectsCompleted': 1 } }
      );
    }
  }

  await project.save();

  if (req.body.acceptHandover) {
    await notifyUsers({
      userIds: [project.manager],
      type: 'project_handover_accepted',
      title: `Handover Accepted: ${project.code}`,
      message: `${req.user.name} accepted handover and closed project "${project.title}" with rating ${req.body.rating}/5.`,
      link: `/admin/projects/${project._id}`,
      sendEmail: true,
    });
  }

  await recordActivity({
    actor: req.user._id,
    action: 'project.client_feedback',
    entityType: 'Project',
    entityId: project._id,
    changes: { rating: req.body.rating, acceptHandover: Boolean(req.body.acceptHandover) },
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Feedback recorded',
    data: { project: shapeProjectForUser(project, req.user) },
  });
});

module.exports = {
  createProject,
  deleteProject,
  listProjects,
  getProject,
  updateProject,
  assignTeamMember,
  updateMilestoneStatus,
  addProjectUpdate,
  completeHandover,
  submitClientFeedback,
};
