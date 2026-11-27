const multer = require('multer');
const env = require('../config/env');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');

function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details;

  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body';
    details = undefined;
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `File exceeds maximum allowed size of ${env.MAX_FILE_SIZE_MB} MB`
        : err.message;
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid identifier for ${err.path || 'resource'}`;
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'MONGOOSE_VALIDATION_ERROR';
    message = 'Database validation failed';
    details = Object.values(err.errors || {}).map((e) => ({
      path: e.path,
      message: e.message,
    }));
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length
      ? `Duplicate value for ${fields.join(', ')}`
      : 'Resource already exists';
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
    message = 'Invalid or expired authentication token';
  }

  if (statusCode >= 500) {
    logger.error(
      {
        err: { message: err.message, name: err.name, stack: err.stack },
        requestId: req.id,
        method: req.method,
        url: req.originalUrl,
      },
      'Unhandled server error'
    );
    if (env.NODE_ENV === 'production') {
      message = 'Internal server error';
      details = undefined;
    }
  }

  const responseBody = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (details !== undefined) {
    responseBody.error.details = details;
  }

  res.status(statusCode).json(responseBody);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
