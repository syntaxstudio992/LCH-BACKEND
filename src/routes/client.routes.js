const express = require('express');
const clientController = require('../controllers/client.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES, INTERNAL_ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const { createClientSchema, updateClientSchema } = require('../validators/crm.validator');

const router = express.Router();
const uploadLogo = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);
router.get('/', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate({ query: paginationQuerySchema }), clientController.listClients);
router.get('/:id', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate({ params: idParamSchema }), clientController.getClient);
router.post('/', authorize(ROLES.ADMIN), validate(createClientSchema), clientController.createClient);
router.patch('/:id', authorize(ROLES.ADMIN), validate(updateClientSchema), clientController.updateClient);
router.post(
  '/:id/logo',
  authorize(ROLES.ADMIN, ROLES.CLIENT),
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadLogo.single('logo'),
  clientController.uploadClientLogo
);
router.delete(
  '/:id/logo',
  authorize(ROLES.ADMIN, ROLES.CLIENT),
  validate({ params: idParamSchema }),
  clientController.deleteClientLogo
);
router.delete('/:id', authorize(ROLES.ADMIN), validate({ params: idParamSchema }), clientController.deleteClient);

module.exports = router;
