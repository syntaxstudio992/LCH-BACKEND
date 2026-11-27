const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const authService = require('../services/auth.service');

const REFRESH_COOKIE_NAME = 'lch_refresh_token';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

const signup = asyncHandler(async (req, res) => {
  const result = await authService.signup({
    payload: req.body,
    ip: req.ip,
  });

  const message = result.user?.emailVerified
    ? 'Registration successful. Your account is active and you may sign in.'
    : 'Registration successful. Please verify your email address to activate login.';

  return sendSuccess(res, {
    statusCode: 201,
    message,
    data: result,
  });
});

const verifyEmail = asyncHandler(async (req, res) => {
  const user = await authService.verifyEmail({
    email: req.body.email,
    otp: req.body.otp,
    purpose: req.body.purpose,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Email verified successfully. You may now sign in.',
    data: { user },
  });
});

const resendVerification = asyncHandler(async (req, res) => {
  await authService.resendVerification({
    email: req.body.email,
    purpose: req.body.purpose,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'If an eligible account matches that email, a verification OTP has been sent.',
    data: null,
  });
});

const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken } = await authService.login({
    email: req.body.email,
    password: req.body.password,
    ip: req.ip,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

  return sendSuccess(res, {
    message: 'Login successful',
    data: { user, accessToken },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const { user, accessToken, refreshToken } = await authService.refreshSession({
    rawRefreshToken,
    ip: req.ip,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

  return sendSuccess(res, {
    message: 'Session refreshed',
    data: { user, accessToken },
  });
});

const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logout({
    rawRefreshToken,
    userId: req.user?._id,
    ip: req.ip,
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });

  return sendSuccess(res, { message: 'Logged out successfully', data: null });
});

const inviteUser = asyncHandler(async (req, res) => {
  const result = await authService.inviteUser({
    payload: req.body,
    actorId: req.user._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Invitation created and dispatched',
    data: result,
  });
});

const acceptInvite = asyncHandler(async (req, res) => {
  const user = await authService.acceptInvite({
    token: req.body.token,
    password: req.body.password,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Account activated successfully. You may now sign in.',
    data: { user },
  });
});

const forgotPassword = asyncHandler(async (req, res) => {
  await authService.forgotPassword({
    email: req.body.email,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'If an account matches that email, password reset instructions have been sent.',
    data: null,
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword({
    token: req.body.token,
    email: req.body.email,
    otp: req.body.otp,
    password: req.body.password,
    ip: req.ip,
  });

  return sendSuccess(res, {
    message: 'Password has been reset successfully. Please sign in again.',
    data: null,
  });
});

const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    data: { user: authService.sanitizeUserOutput(req.user) },
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword({
    userId: req.user._id,
    currentPassword: req.body.currentPassword,
    newPassword: req.body.newPassword,
    ip: req.ip,
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
  });

  return sendSuccess(res, {
    message: 'Password updated. Please log in again.',
    data: null,
  });
});

module.exports = {
  signup,
  verifyEmail,
  resendVerification,
  login,
  refresh,
  logout,
  inviteUser,
  acceptInvite,
  forgotPassword,
  resetPassword,
  getMe,
  changePassword,
};
