const ApiError = require('../utils/ApiError');
const logger = require('../config/logger');

/**
 * Validates req.body, req.query, and req.params using Zod schemas.
 * Replaces validated sections with parsed/stripped output to prevent mass assignment.
 */
function validate(schemas = {}) {
  return function validateMiddleware(req, _res, next) {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      if (err && err.name === 'ZodError') {
        const details = err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        logger.warn(
          { method: req.method, url: req.originalUrl, details },
          'Request validation failed'
        );
        return next(new ApiError(400, 'Validation failed', 'VALIDATION_ERROR', details));
      }
      return next(err);
    }
  };
}

module.exports = validate;
