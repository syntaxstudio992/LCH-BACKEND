const express = require('express');
const projectController = require('../controllers/project.controller');
const operationsController = require('../controllers/operations.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES, INTERNAL_ROLES, STAFF_ROLES, ALL_ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  listProjectsSchema,
  createProjectSchema,
  updateProjectSchema,
  assignProjectTeamSchema,
  milestoneUpdateSchema,
  addProjectUpdateSchema,
  handoverProjectSchema,
  projectFeedbackSchema,
  projectAttachmentParamSchema,
  createContentItemSchema,
  updateContentItemSchema,
  contentItemParamSchema,
  createOpsSummarySchema,
} = require('../validators/delivery.validator');

const router = express.Router();
const uploadAttachment = createUploadMiddleware();
const uploadCreative = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);
router.get('/', authorize(...ALL_ROLES), validate(listProjectsSchema), projectController.listProjects);
router.post('/', authorize(...INTERNAL_ROLES), validate(createProjectSchema), projectController.createProject);
router.get('/:id', authorize(...ALL_ROLES), validate({ params: idParamSchema }), projectController.getProject);
router.patch('/:id', authorize(...INTERNAL_ROLES), validate(updateProjectSchema), projectController.updateProject);
router.delete('/:id', authorize(ROLES.ADMIN), validate({ params: idParamSchema }), projectController.deleteProject);
router.post('/:id/team', authorize(...INTERNAL_ROLES), validate(assignProjectTeamSchema), projectController.assignTeamMember);
router.patch('/:id/milestones/:milestoneId', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate(milestoneUpdateSchema), projectController.updateMilestoneStatus);
router.post('/:id/updates', authorize(...ALL_ROLES), validate(addProjectUpdateSchema), projectController.addProjectUpdate);
router.post('/:id/handover', authorize(...INTERNAL_ROLES), validate(handoverProjectSchema), projectController.completeHandover);
router.post('/:id/feedback', authorize(ROLES.CLIENT), validate(projectFeedbackSchema), projectController.submitClientFeedback);

// Project Attachments
router.post(
  '/:id/attachments',
  authorize(...STAFF_ROLES, ROLES.CLIENT),
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadAttachment.single('file'),
  operationsController.uploadProjectAttachment
);
router.get(
  '/:id/attachments/:attachmentId',
  authorize(...ALL_ROLES),
  validate(projectAttachmentParamSchema),
  operationsController.downloadProjectAttachment
);
router.delete(
  '/:id/attachments/:attachmentId',
  authorize(...STAFF_ROLES, ROLES.CLIENT),
  validate(projectAttachmentParamSchema),
  operationsController.deleteProjectAttachment
);

// Digital Marketing Content Calendar
router.get(
  '/:id/content-calendar',
  authorize(...ALL_ROLES),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  operationsController.listContentCalendar
);
router.post(
  '/:id/content-calendar',
  authorize(...STAFF_ROLES),
  validate(createContentItemSchema),
  operationsController.createContentCalendarItem
);
router.patch(
  '/:id/content-calendar/:itemId',
  authorize(...STAFF_ROLES, ROLES.CLIENT),
  validate(updateContentItemSchema),
  operationsController.updateContentCalendarItem
);
router.post(
  '/:id/content-calendar/:itemId/creative',
  authorize(...STAFF_ROLES),
  uploadLimiter,
  validate(contentItemParamSchema),
  uploadCreative.single('creative'),
  operationsController.uploadContentCalendarCreative
);
router.delete(
  '/:id/content-calendar/:itemId',
  authorize(...INTERNAL_ROLES),
  validate(contentItemParamSchema),
  operationsController.deleteContentCalendarItem
);

// Marketing & E-commerce Operational Summaries
router.get(
  '/:id/ops-reports',
  authorize(...ALL_ROLES),
  validate({ params: idParamSchema, query: paginationQuerySchema }),
  operationsController.listOpsReports
);
router.post(
  '/:id/ops-reports',
  authorize(...STAFF_ROLES),
  validate(createOpsSummarySchema),
  operationsController.createOpsReport
);

module.exports = router;
