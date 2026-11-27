const Counter = require('../models/Counter');

/**
 * Atomically generates sequential human-readable identifiers (e.g. LCH-P-0001).
 */
async function getNextCode(counterKey, prefix, padLength = 4) {
  const doc = await Counter.findOneAndUpdate(
    { _id: counterKey },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const num = String(doc.seq).padStart(padLength, '0');
  return `${prefix}-${num}`;
}

module.exports = {
  getNextCode,
};
