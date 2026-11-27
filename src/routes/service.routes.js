const express = require('express');
const serviceController = require('../controllers/service.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES, INTERNAL_ROLES } = require('../constants/roles');
const { idParamSchema } = require('../validators/common.validator');
const {
  createServiceSchema,
  updateServiceSchema,
  toggleServiceSchema,
} = require('../validators/crm.validator');

const router = express.Router();
const uploadServiceImg = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);
router.get('/', authorize(...INTERNAL_ROLES), serviceController.listAllServices);
router.get('/:id', authorize(...INTERNAL_ROLES), validate({ params: idParamSchema }), serviceController.getService);
router.post('/', authorize(ROLES.ADMIN), validate(createServiceSchema), serviceController.createService);
router.patch('/:id', authorize(ROLES.ADMIN), validate(updateServiceSchema), serviceController.updateService);
router.patch('/:id/toggle', authorize(ROLES.ADMIN), validate(toggleServiceSchema), serviceController.toggleService);
router.post(
  '/:id/image',
  authorize(ROLES.ADMIN),
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadServiceImg.single('image'),
  serviceController.uploadServiceImage
);
router.delete(
  '/:id/image',
  authorize(ROLES.ADMIN),
  validate({ params: idParamSchema }),
  serviceController.deleteServiceImage
);
router.delete('/:id', authorize(ROLES.ADMIN), validate({ params: idParamSchema }), serviceController.deleteService);

module.exports = router;
