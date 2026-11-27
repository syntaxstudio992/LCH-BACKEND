const Task = require('../models/Task');
const Project = require('../models/Project');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { ROLES } = require('../constants/roles');
const { assertProjectAccess } = require('../services/scope.service');
const { recordActivity } = require('../services/audit.service');

const listTasks = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'dueDate', 'priority', 'status'],
    '-createdAt'
  );

  const filter = {};
  if (req.query.projectId) filter.projectId = req.query.projectId;
  if (req.query.status) filter.status = req.query.status;

  if (req.user.role === ROLES.SPECIALIST) {
    filter.assignee = req.user._id;
  } else if (req.query.assignee) {
    filter.assignee = req.query.assignee;
  }

  const [tasks, total] = await Promise.all([
    Task.find(filter)
      .populate('projectId', 'code title')
      .populate('assignee', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Task.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { tasks },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getTask = asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.id)
    .populate('projectId', 'code title clientId team')
    .populate('assignee', 'name email role');
  if (!task) {
    throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
  }
  if (req.user.role === ROLES.SPECIALIST && String(task.assignee?._id || task.assignee) !== String(req.user._id)) {
    throw new ApiError(403, 'Specialists can only view tasks assigned to them', 'FORBIDDEN');
  }
  return sendSuccess(res, { data: { task } });
});

const deleteTask = asyncHandler(async (req, res) => {
  const task = await Task.findByIdAndDelete(req.params.id);
  if (!task) {
    throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'task.deleted',
    entityType: 'Task',
    entityId: task._id,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Task deleted', data: null });
});

const createTask = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.body.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }

  const task = await Task.create(req.body);

  await recordActivity({
    actor: req.user._id,
    action: 'task.created',
    entityType: 'Task',
    entityId: task._id,
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Task created', data: { task } });
});

const updateTask = asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.id);
  if (!task) {
    throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
  }

  const project = await Project.findOne({ _id: task.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Parent project not found', 'PROJECT_NOT_FOUND');
  }

  if (req.user.role === ROLES.SPECIALIST) {
    assertProjectAccess(req.user, project);
    if (String(task.assignee) !== String(req.user._id)) {
      throw new ApiError(403, 'Specialists can only update their assigned tasks', 'FORBIDDEN');
    }
    if (req.body.status) {
      task.status = req.body.status;
    }
  } else {
    Object.assign(task, req.body);
  }

  if (task.status === 'done' && !task.completedAt) {
    task.completedAt = new Date();
  }
  await task.save();

  return sendSuccess(res, { message: 'Task updated', data: { task } });
});

const addTaskComment = asyncHandler(async (req, res) => {
  const task = await Task.findById(req.params.id);
  if (!task) {
    throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
  }

  if (req.user.role === ROLES.SPECIALIST && String(task.assignee) !== String(req.user._id)) {
    throw new ApiError(403, 'Not assigned to this task', 'FORBIDDEN');
  }

  task.comments.push({ by: req.user._id, text: req.body.text, at: new Date() });
  await task.save();

  return sendSuccess(res, { statusCode: 201, message: 'Comment added', data: { task } });
});

module.exports = {
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  addTaskComment,
};
