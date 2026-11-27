const express = require('express');
const authController = require('../controllers/auth.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize, verifyCookieOrigin } = require('../middlewares/auth.middleware');
const { authLimiter, signupLimiter } = require('../middlewares/rateLimiter.middleware');
const { ROLES } = require('../constants/roles');
const {
  signupSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  loginSchema,
  inviteUserSchema,
  acceptInviteSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
} = require('../validators/auth.validator');

const router = express.Router();

router.post('/signup', signupLimiter, validate(signupSchema), authController.signup);
router.post('/verify-email', authLimiter, validate(verifyEmailSchema), authController.verifyEmail);
router.post(
  '/resend-verification',
  authLimiter,
  validate(resendVerificationSchema),
  authController.resendVerification
);
router.post('/login', authLimiter, validate(loginSchema), authController.login);
router.post('/refresh', verifyCookieOrigin, authController.refresh);
router.post('/logout', verifyCookieOrigin, authController.logout);
router.post(
  '/invite',
  authenticate,
  authorize(ROLES.ADMIN),
  validate(inviteUserSchema),
  authController.inviteUser
);
router.post('/accept-invite', authLimiter, validate(acceptInviteSchema), authController.acceptInvite);
router.post(
  '/forgot-password',
  authLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  '/reset-password',
  authLimiter,
  validate(resetPasswordSchema),
  authController.resetPassword
);
router.get('/me', authenticate, authController.getMe);
router.patch('/me/password', authenticate, validate(changePasswordSchema), authController.changePassword);

module.exports = router;
