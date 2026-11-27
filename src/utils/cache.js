/**
 * Lightweight bounded in-memory TTL cache for hot read paths.
 */
class TtlCache {
  constructor({ ttlMs = 30000, maxSize = 500 } = {}) {
    this.ttlMs = ttlMs;
    this.maxSize = maxSize;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, customTtlMs) {
    if (this.store.size >= this.maxSize && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (customTtlMs ?? this.ttlMs),
    });
  }

  del(key) {
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

const authUserCache = new TtlCache({ ttlMs: 20 * 1000, maxSize: 1000 });
const publicDataCache = new TtlCache({ ttlMs: 60 * 1000, maxSize: 100 });

function invalidateAuthUser(userId) {
  if (userId) {
    authUserCache.del(String(userId));
  }
}

function invalidatePublicCache() {
  publicDataCache.clear();
}

module.exports = {
  TtlCache,
  authUserCache,
  publicDataCache,
  invalidateAuthUser,
  invalidatePublicCache,
};
