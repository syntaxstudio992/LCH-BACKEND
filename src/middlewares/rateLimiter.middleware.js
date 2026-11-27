const rateLimit = require('express-rate-limit');
const env = require('../config/env');

function createRateLimiter({ windowMs, max, message, code = 'RATE_LIMIT_EXCEEDED' }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code,
          message,
        },
      });
    },
  });
}

const isTest = env.NODE_ENV === 'test';

const apiLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: isTest ? 5000 : env.RATE_LIMIT_MAX,
  message: 'Too many requests from this IP. Please try again later.',
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : env.AUTH_RATE_LIMIT_MAX,
  message: 'Too many authentication attempts. Please wait 15 minutes before retrying.',
  code: 'AUTH_RATE_LIMIT_EXCEEDED',
});

const signupLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : env.SIGNUP_RATE_LIMIT_MAX,
  message: 'Too many registration attempts from this IP. Please try again later.',
  code: 'SIGNUP_RATE_LIMIT_EXCEEDED',
});

const inquiryLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 1000 : env.INQUIRY_RATE_LIMIT_MAX,
  message: 'Too many inquiries submitted. Please try again later.',
  code: 'INQUIRY_RATE_LIMIT_EXCEEDED',
});

const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 1000 : env.UPLOAD_RATE_LIMIT_MAX,
  message: 'Too many upload requests. Please wait before uploading again.',
  code: 'UPLOAD_RATE_LIMIT_EXCEEDED',
});

module.exports = {
  createRateLimiter,
  apiLimiter,
  authLimiter,
  signupLimiter,
  inquiryLimiter,
  uploadLimiter,
};
