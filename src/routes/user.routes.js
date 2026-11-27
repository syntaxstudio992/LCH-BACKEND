const express = require('express');
const userController = require('../controllers/user.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { paginationQuerySchema } = require('../validators/common.validator');
const { updateOwnProfileSchema } = require('../validators/user.validator');

const router = express.Router();
const uploadAvatar = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);

router.get('/me', userController.getOwnProfile);
router.patch(
  '/me',
  uploadLimiter,
  uploadAvatar.single('avatar'),
  validate(updateOwnProfileSchema),
  userController.updateOwnProfile
);
router.post(
  '/me/avatar',
  uploadLimiter,
  uploadAvatar.single('avatar'),
  userController.uploadOwnAvatar
);
router.delete('/me/avatar', userController.deleteOwnAvatar);
router.get('/me/inquiries', validate({ query: paginationQuerySchema }), userController.listOwnInquiries);

module.exports = router;
