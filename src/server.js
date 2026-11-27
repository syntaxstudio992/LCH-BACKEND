const env = require('./config/env');
const logger = require('./config/logger');
const { connectDB, disconnectDB } = require('./config/db');
const createApp = require('./app');
const { getOrCreateSettings } = require('./controllers/public.controller');
const { ensureConfiguredAdmin } = require('./seeds/seedAll');
const { startReminderJob, stopReminderJob } = require('./jobs/reminders.job');

let server = null;

async function startServer() {
  await connectDB();
  await ensureConfiguredAdmin();
  await getOrCreateSettings();

  if (env.ENABLE_CRON_JOBS) {
    startReminderJob();
  }

  const app = createApp();
  server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'LCH Backend API server listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    stopReminderJob();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error({ err: err.message }, 'Failed to start server');
  process.exit(1);
});
