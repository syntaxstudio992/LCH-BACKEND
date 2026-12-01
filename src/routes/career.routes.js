const express = require('express');
const careerController = require('../controllers/career.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { inquiryLimiter } = require('../middlewares/rateLimiter.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema } = require('../validators/common.validator');
const {
  updateCareerDomainSchema,
  createCustomDomainSchema,
  applyCareerSchema,
  listCareerApplicationsSchema,
  updateCareerApplicationStatusSchema,
} = require('../validators/career.validator');

const router = express.Router();

// Admin application management routes (must precede /:id)
router.get(
  '/applications',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(listCareerApplicationsSchema),
  careerController.listApplications
);
router.get(
  '/applications/:id',
  authenticate,
  authorize(ROLES.ADMIN),
  validate({ params: idParamSchema }),
  careerController.getApplicationDetail
);
router.patch(
  '/applications/:id/status',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(updateCareerApplicationStatusSchema),
  careerController.updateApplicationStatus
);

// Public career application submission
router.post('/apply', inquiryLimiter, validate(applyCareerSchema), careerController.applyForCareer);

// Job domains & opening counts
router.get('/', careerController.listDomains);
router.post(
  '/',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(createCustomDomainSchema),
  careerController.createCustomDomain
);
router.get('/:id', validate({ params: idParamSchema }), careerController.getDomain);
router.put(
  '/:id',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(updateCareerDomainSchema),
  careerController.updateDomainOpeningCount
);
router.delete(
  '/:id',
  authenticate,
  authorize(ROLES.ADMIN),
  validate({ params: idParamSchema }),
  careerController.deleteDomain
);

module.exports = router;
