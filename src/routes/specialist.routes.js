const express = require('express');
const specialistController = require('../controllers/specialist.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createSpecialistSchema,
  updateSpecialistSchema,
  evaluateSpecialistSchema,
  updateSpecialistPerformanceSchema,
} = require('../validators/delivery.validator');

const router = express.Router();
const uploadPhoto = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);
router.get('/', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate({ query: paginationQuerySchema }), specialistController.listSpecialists);
router.get('/:id', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.SPECIALIST), validate({ params: idParamSchema }), specialistController.getSpecialist);
router.post('/', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(createSpecialistSchema), specialistController.createSpecialist);
router.patch('/:id', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(updateSpecialistSchema), specialistController.updateSpecialist);
router.post(
  '/:id/photo',
  authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.SPECIALIST),
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadPhoto.single('photo'),
  specialistController.uploadSpecialistPhoto
);
router.delete(
  '/:id/photo',
  authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.SPECIALIST),
  validate({ params: idParamSchema }),
  specialistController.deleteSpecialistPhoto
);
router.post('/:id/evaluate', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(evaluateSpecialistSchema), specialistController.evaluateSpecialist);
router.patch('/:id/performance', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(updateSpecialistPerformanceSchema), specialistController.updateSpecialistPerformance);

module.exports = router;
