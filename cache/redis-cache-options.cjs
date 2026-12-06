/**
 * Shared options for @trieb.work/nextjs-turbo-redis-cache handlers.
 *
 * Used by:
 * - cache/components-handler.cjs → cacheHandlers.default ('use cache')
 *
 * Reuses existing env: REDIS_HOST, REDIS_PORT, REDIS_PASSWORD.
 * Redis server must have: notify-keyspace-events Exe
 *
 * Logical DBs on this host:
 * - 0 — API rate limiting / bans (ioredis)
 * - 1 — ItemV2 HTTP cache + auth (ioredis redisCache)
 * - 2 — Next.js Cache Components handler (this package)
 */

const { readFileSync } = require('node:fs');
const path = require('node:path');

/** Every Cache Components key (entries and the lib's tag hashes) starts with this. */
const KEY_PREFIX_BASE = 'itemdb:cc:';

/**
 * Build this server runs: `<distDir>/BUILD_ID` (written by `next build`, read from the app's
 * directory; distDir = `BUILD_DIR` or `.next`, as in next.config.ts), else `BUILD_ID` (set by
 * the deploy), else `dev`.
 *
 * @param {string} [cwd]
 */
function getBuildId(cwd = process.cwd()) {
  try {
    const distDir = process.env.BUILD_DIR || '.next';
    const fromFile = readFileSync(path.join(cwd, distDir, 'BUILD_ID'), 'utf8').trim();
    if (fromFile) return fromFile;
  } catch {
    // No build output yet (`next build` itself, tests).
  }
  return process.env.BUILD_ID || 'dev';
}

/**
 * Key prefix of one build: `itemdb:cc:<buildId>:`. Each build gets its own entries and tag
 * hashes, so the deploy can delete the previous builds' keys by prefix
 * (scripts/purge-old-cache-keys.cjs) instead of leaving them in Redis until their TTL.
 *
 * @param {string} [buildId]
 */
function getCacheKeyPrefix(buildId = getBuildId()) {
  return `${KEY_PREFIX_BASE}${buildId}:`;
}

/** @returns {string | undefined} */
function buildRedisUrl() {
  const host = process.env.REDIS_HOST;
  const port = process.env.REDIS_PORT || '6379';
  const password = process.env.REDIS_PASSWORD;

  if (!host || !password) {
    return undefined;
  }

  return `redis://:${encodeURIComponent(password)}@${host}:${port}`;
}

/**
 * @returns {import('@trieb.work/nextjs-turbo-redis-cache').CreateRedisStringsHandlerOptions}
 */
function getRedisCacheHandlerOptions() {
  const redisUrl = buildRedisUrl();

  if (!redisUrl) {
    throw new Error(
      '[cache] Redis cache handler enabled but REDIS_HOST / REDIS_PASSWORD is missing'
    );
  }

  const timeoutMs = Number.parseInt(process.env.REDIS_COMMAND_TIMEOUT_MS || '', 10);

  return {
    redisUrl,
    database: 2,
    keyPrefix: getCacheKeyPrefix(),
    getTimeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 750,
    revalidateTagQuerySize: 250,
    sharedTagsKey: '__sharedTags__',
    // Full HSCAN of sharedTags + SCAN of every key per worker; pub/sub keeps maps in sync,
    // so this is only a safety net (each resync moves ~190k entries).
    avgResyncIntervalMs: 12 * 60 * 60 * 1_000,
    redisGetDeduplication: true,
    inMemoryCachingTime: 10_000,
    defaultStaleAge: 1209600,
    estimateExpireAge: (staleAge) => staleAge * 2,
    clientOptions: {
      password: process.env.REDIS_PASSWORD,
    },
    killContainerOnErrorThreshold: 0,
  };
}

/**
 * Upper bound (3 days) for a Cache Components entry's `expire` (Redis TTL). The deploy deletes
 * the previous builds' keys, but if that step fails (or a build is stopped by hand) they would
 * otherwise stay forever: scopes that fall back to the `default` profile have
 * `expire: INFINITE_CACHE`.
 */
const MAX_EXPIRE_SECONDS = 60 * 60 * 24 * 3;

module.exports = {
  KEY_PREFIX_BASE,
  buildRedisUrl,
  getBuildId,
  getCacheKeyPrefix,
  getRedisCacheHandlerOptions,
  MAX_EXPIRE_SECONDS,
};
