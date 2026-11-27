const express = require('express');
const adminController = require('../controllers/admin.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize, verifyCookieOrigin } = require('../middlewares/auth.middleware');
const { authLimiter, uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const { loginSchema, changePasswordSchema } = require('../validators/auth.validator');
const {
  listAdminUsersSchema,
  updateUserSchema,
  userLifecycleActionSchema,
  updateSiteSettingsSchema,
  updateWebsiteContentSchema,
  uploadWebsiteContentMediaSchema,
  sendAdminNotificationSchema,
} = require('../validators/admin.validator');

const router = express.Router();
const uploadImage = createUploadMiddleware(IMAGE_MIME_TYPES);

// Dedicated Admin Authentication
router.post('/auth/login', authLimiter, validate(loginSchema), adminController.adminLogin);
router.post('/auth/refresh', verifyCookieOrigin, adminController.adminRefresh);
router.post('/auth/logout', verifyCookieOrigin, adminController.adminLogout);
router.get('/auth/me', authenticate, authorize(ROLES.ADMIN), adminController.adminGetMe);
router.patch(
  '/auth/password',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(changePasswordSchema),
  adminController.adminChangePassword
);

// Protected Admin Management Namespace
router.use(authenticate, authorize(ROLES.ADMIN));

router.get('/dashboard', adminController.getAdminDashboard);

router.get('/users', validate(listAdminUsersSchema), adminController.listUsers);
router.get('/users/:id', validate({ params: idParamSchema }), adminController.getUserDetail);
router.patch('/users/:id', validate(updateUserSchema), adminController.updateUser);
router.patch(
  '/users/:id/status',
  validate(userLifecycleActionSchema),
  adminController.updateUserLifecycleStatus
);
router.post(
  '/users/:id/avatar',
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadImage.single('avatar'),
  adminController.uploadUserAvatar
);
router.delete(
  '/users/:id/avatar',
  validate({ params: idParamSchema }),
  adminController.deleteUserAvatar
);
router.delete('/users/:id', validate({ params: idParamSchema }), adminController.deleteUserSafely);

router.get('/settings', adminController.getSettings);
router.patch('/settings', validate(updateSiteSettingsSchema), adminController.updateSettings);

router.get('/content', adminController.getWebsiteContent);
router.patch('/content', validate(updateWebsiteContentSchema), adminController.updateWebsiteContent);
router.post(
  '/content/media',
  uploadLimiter,
  uploadImage.single('image'),
  validate(uploadWebsiteContentMediaSchema),
  adminController.uploadWebsiteContentMedia
);

router.post(
  '/notifications',
  validate(sendAdminNotificationSchema),
  adminController.sendAdminNotification
);

router.get('/audit-logs', validate({ query: paginationQuerySchema }), adminController.listAuditLogs);

module.exports = router;
