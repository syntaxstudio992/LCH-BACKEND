const env = require('./env');
const logger = require('./logger');
const ApiError = require('../utils/ApiError');

function normalizeOrigin(rawOrigin) {
  const trimmed = String(rawOrigin || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('*')) {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch (_err) {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}

function buildAllowedOrigins() {
  const origins = new Set(
    (env.CORS_ORIGINS || []).map((entry) => normalizeOrigin(entry)).filter(Boolean)
  );
  for (const extra of [env.APP_URL, env.FRONTEND_URL, process.env.FRONTEND_URL]) {
    if (extra) {
      const normalized = normalizeOrigin(extra);
      if (normalized && normalized !== '*') {
        origins.add(normalized);
      }
    }
  }
  return origins;
}

function matchesWildcardPattern(pattern, origin) {
  if (!pattern.includes('*')) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`, 'i').test(origin);
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  if (env.CORS_ALLOW_ALL || process.env.CORS_ALLOW_ALL === 'true') {
    return true;
  }

  const normalizedIncoming = normalizeOrigin(origin);
  if (!normalizedIncoming) return false;

  const allowed = buildAllowedOrigins();
  if (allowed.has(normalizedIncoming)) {
    return true;
  }

  for (const entry of allowed) {
    if (entry !== '*' && matchesWildcardPattern(entry, normalizedIncoming)) {
      return true;
    }
  }

  return false;
}

const corsOptions = {
  origin(origin, callback) {
    // Allow requests without an Origin header (curl, server-to-server, mobile apps, health checks)
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    logger.warn(
      { rejectedOrigin: origin, allowedOrigins: [...buildAllowedOrigins()] },
      'Origin blocked by CORS policy'
    );
    return callback(new ApiError(403, 'Origin not allowed by CORS policy', 'CORS_FORBIDDEN'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'Accept',
    'Origin',
    'X-Requested-With',
    'X-Request-Id',
    'X-CSRF-Token',
    'Cache-Control',
    'Pragma',
  ],
  exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
  optionsSuccessStatus: 204,
  maxAge: 600,
};

corsOptions.isOriginAllowed = isOriginAllowed;
corsOptions.normalizeOrigin = normalizeOrigin;

module.exports = corsOptions;
