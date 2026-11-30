const express = require('express');
const crypto = require('crypto');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');
const env = require('./config/env');
const logger = require('./config/logger');
const corsOptions = require('./config/cors');
const { getDBHealth } = require('./config/db');
const sanitizeRequest = require('./middlewares/sanitize.middleware');
const { apiLimiter } = require('./middlewares/rateLimiter.middleware');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');
const apiRoutes = require('./routes');
const careerRoutes = require('./routes/career.routes');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use((req, res, next) => {
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();
    req.id = String(requestId);
    res.setHeader('X-Request-Id', req.id);
    next();
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  app.use(compression({ threshold: 1024, level: 6 }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.id,
      })
    );
  }

  app.get('/health', (_req, res) => {
    const db = getDBHealth();
    res.status(db.ready ? 200 : 503).json({
      success: db.ready,
      data: {
        service: 'lch-backend',
        status: db.ready ? 'healthy' : 'degraded',
        database: db.status,
      },
    });
  });

  app.use('/api/v1', apiLimiter, apiRoutes);
  app.use('/career', apiLimiter, careerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = createApp;
