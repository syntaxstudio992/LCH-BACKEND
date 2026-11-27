const env = require('./env');
const ApiError = require('../utils/ApiError');

const corsOptions = {
  origin(origin, callback) {
    // Allow requests without an Origin header (curl, server-to-server, mobile apps, health checks)
    if (!origin) {
      return callback(null, true);
    }
    if (env.CORS_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new ApiError(403, 'Origin not allowed by CORS policy', 'CORS_FORBIDDEN'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-CSRF-Token'],
  exposedHeaders: ['X-Request-Id'],
  maxAge: 600,
};

module.exports = corsOptions;
