const mongoose = require('mongoose');
const env = require('./env');
const logger = require('./logger');

mongoose.set('strictQuery', true);

async function connectDB(uri = env.MONGO_URI) {
  await mongoose.connect(uri, {
    autoIndex: env.NODE_ENV !== 'production',
    maxPoolSize: 20,
    minPoolSize: env.NODE_ENV === 'test' ? 1 : 2,
    compressors: ['zlib'],
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

function getDBHealth() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  const readyState = mongoose.connection.readyState;
  return {
    status: states[readyState] || 'unknown',
    ready: readyState === 1,
  };
}

/**
 * Checks whether the current MongoDB topology supports multi-document ACID transactions.
 * Standalone MongoDB instances (often used in local dev) do not support sessions/transactions.
 */
function supportsTransactions() {
  try {
    const client = mongoose.connection.getClient();
    const topologyType = client?.topology?.description?.type || '';
    return topologyType.includes('ReplicaSet') || topologyType === 'Sharded';
  } catch (_err) {
    return false;
  }
}

module.exports = {
  connectDB,
  disconnectDB,
  getDBHealth,
  supportsTransactions,
};
