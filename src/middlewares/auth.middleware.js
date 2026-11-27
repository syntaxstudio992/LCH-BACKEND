const User = require('../models/User');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { verifyAccessToken } = require('../utils/tokens');
const { authUserCache } = require('../utils/cache');

const AUTH_USER_PROJECTION =
  '_id name email phone role accountType accountStatus emailVerified clientId specialistId companyName country state city address referralSource bio designation dateOfBirth gender skills socialLinks emergencyContact notificationPreferences avatar isActive isDeleted lastLoginAt createdAt avatarUrl';

async function loadActiveUserForAuth(userId) {
  const cacheKey = String(userId);
  const cached = authUserCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const user = await User.findById(userId).select(AUTH_USER_PROJECTION).lean();
  if (user && !user.isDeleted && user.isActive && (user.accountStatus || 'active') === 'active') {
    authUserCache.set(cacheKey, user);
  }
  return user;
}

const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new ApiError(401, 'Authentication token missing', 'UNAUTHORIZED');
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (_err) {
    throw new ApiError(401, 'Invalid or expired access token', 'INVALID_TOKEN');
  }

  if (decoded.type !== 'access' || !decoded.sub) {
    throw new ApiError(401, 'Invalid token type', 'INVALID_TOKEN');
  }

  const user = await loadActiveUserForAuth(decoded.sub);
  if (!user || user.isDeleted || !user.isActive || (user.accountStatus || 'active') !== 'active') {
    throw new ApiError(401, 'Account is inactive, suspended, or no longer exists', 'ACCOUNT_INACTIVE');
  }

  req.user = user;
  req.tokenClaims = decoded;
  next();
});

const optionalAuthenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return next();
  }
  try {
    const decoded = verifyAccessToken(token);
    if (decoded.type === 'access' && decoded.sub) {
      const user = await loadActiveUserForAuth(decoded.sub);
      if (user && !user.isDeleted && user.isActive && (user.accountStatus || 'active') === 'active') {
        req.user = user;
        req.tokenClaims = decoded;
      }
    }
  } catch (_err) {
    // Ignore invalid optional token on public endpoints
  }
  return next();
});

function authorize(...allowedRoles) {
  return function authorizeMiddleware(req, _res, next) {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action', 'FORBIDDEN'));
    }
    return next();
  };
}

/**
 * CSRF defense for cookie-authenticated endpoints (refresh/logout).
 * Verifies Origin or Referer matches configured CORS_ORIGINS when sent by browsers.
 */
function verifyCookieOrigin(req, _res, next) {
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    if (!env.CORS_ORIGINS.includes(origin)) {
      return next(new ApiError(403, 'Cross-site request rejected', 'CSRF_ORIGIN_MISMATCH'));
    }
    return next();
  }

  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!env.CORS_ORIGINS.includes(refOrigin)) {
        return next(new ApiError(403, 'Cross-site referer rejected', 'CSRF_REFERER_MISMATCH'));
      }
    } catch (_err) {
      return next(new ApiError(403, 'Invalid referer header', 'CSRF_INVALID_REFERER'));
    }
  }

  return next();
}

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  verifyCookieOrigin,
};
