const pino = require('pino');
const env = require('./env');

const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.newPassword',
      '*.currentPassword',
      '*.refreshToken',
      '*.refreshTokenHash',
      '*.token',
      '*.accessToken',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'lch-backend',
    env: env.NODE_ENV,
  },
});

module.exports = logger;
