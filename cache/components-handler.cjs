/**
 * Cache Components handler (cacheHandlers.default).
 * 'use cache', cacheTag(), cacheLife(), revalidateTag() from App Router.
 *
 * RedisCacheComponentsHandler connects in its constructor. Export a Proxy so
 * Next can resolve/load this module without opening Redis until the first
 * real method call. Options are applied on that first use (1.17+).
 *
 * The `has` trap must not construct the handler — `'prop' in proxy` would
 * otherwise open Redis (and reconnect forever if Redis is down).
 *
 * In practice the first use is the load itself: Next loads this module with
 * `import(path).then((mod) => mod.default || mod)`, and resolving that Promise with the Proxy
 * reads `proxy.then`, which constructs the handler at server start. That is
 * what installs the tag mirror (tags-manifest-mirror.cjs) before any page is served, so a worker
 * serving only stored pages still sees revalidations from other workers. If the Proxy ever skips
 * `then` / `default`, construct the handler eagerly at runtime instead.
 *
 * Handler calls are counted into aggregated Sentry metrics (see cache-metrics.cjs).
 */
const { getRedisCacheComponentsHandler } = require('@trieb.work/nextjs-turbo-redis-cache');
const { MAX_EXPIRE_SECONDS, getRedisCacheHandlerOptions } = require('./redis-cache-options.cjs');
const { instrument, measureReady, startEventLoopMonitor } = require('./cache-metrics.cjs');
const { mirrorRevalidatedTags } = require('./tags-manifest-mirror.cjs');

const options = getRedisCacheHandlerOptions();

/** The handler skips Redis during `next build`: nothing worth measuring there. */
const metricsEnabled = process.env.NEXT_PHASE !== 'phase-production-build';

const CACHE_READY_SYMBOL = Symbol.for('itemdb.cacheComponentsReady');

/**
 * Checks whether both tag SyncedMaps finished their initial Redis sync + pub/sub setup.
 * Fails open if a future library version renames the internal maps.
 *
 * @param {any} current
 * @returns {boolean}
 */
function isHandlerReady(current) {
  const maps = [current?.revalidatedTagsMap, current?.sharedTagsMap];
  if (maps.some((map) => !map || typeof map.isSetUp !== 'boolean')) return true;
  return maps.every((map) => map.isSetUp);
}

const PID_LOGS_SYMBOL = Symbol.for('itemdb.redisLogsWithPid');

/** First argument of the lib's own `console.error` / `console.warn` calls. */
const REDIS_LOG_PATTERN =
  /Redis|^Subscriber client error|^Error during (initial sync|cleanup|periodic resync)|^Error setting up pub\/sub/;

/**
 * Adds `(pid N)` to the lib's error and warning lines (Redis timeouts, failed writes, client
 * errors). PM2 merges the 5 workers into one log, and without the pid a Redis timeout can't be
 * lined up with the `[eventloop] blocked` line of the same worker. The lib logs with `console`
 * directly and takes no logger, so this wraps `console.error` / `console.warn` once per process
 * and changes only lines whose first argument matches `REDIS_LOG_PATTERN`.
 */
function addPidToRedisLogs() {
  if (/** @type {any} */ (globalThis)[PID_LOGS_SYMBOL]) return;
  /** @type {any} */ (globalThis)[PID_LOGS_SYMBOL] = true;

  /** @param {(...args: any[]) => void} original */
  const withPid = (original) =>
    function (/** @type {any} */ thisArg, /** @type {any[]} */ ...args) {
      if (typeof args[0] === 'string' && REDIS_LOG_PATTERN.test(args[0])) {
        args[0] = `${args[0]} (pid ${process.pid})`;
      }
      return original.apply(thisArg, args);
    };
  const error = withPid(console.error);
  const warn = withPid(console.warn);
  console.error = (...args) => error(console, ...args);
  console.warn = (...args) => warn(console, ...args);
}

/** @type {ReturnType<typeof getRedisCacheComponentsHandler> | undefined} */
let handler;

function getHandler() {
  if (!handler) {
    addPidToRedisLogs();
    handler = getRedisCacheComponentsHandler(options);
    if (metricsEnabled) {
      measureReady(handler);
      startEventLoopMonitor(getTimeouts().getTimeoutMs);
      globalThis[CACHE_READY_SYMBOL] = () => isHandlerReady(handler);
    }
    mirrorRevalidatedTags(handler);
  }
  return handler;
}

/** Timeouts the handler actually uses (the lib resolves env vars and defaults). */
function getTimeouts() {
  const current = /** @type {{ getTimeoutMs?: number, writeTimeoutMs?: number }} */ (getHandler());
  const getTimeoutMs = current.getTimeoutMs ?? options.getTimeoutMs ?? 500;
  return { getTimeoutMs, writeTimeoutMs: current.writeTimeoutMs ?? getTimeoutMs };
}

/** @type {Map<string, Function>} */
const instrumentedMethods = new Map();

/**
 * @param {string} op
 * @param {Function} fn
 */
function getInstrumented(op, fn) {
  let wrapped = instrumentedMethods.get(op);
  if (!wrapped) {
    wrapped = instrument(op, fn, getTimeouts);
    instrumentedMethods.set(op, wrapped);
  }
  return wrapped;
}

/** Methods Next.js Cache Components expects on the handler. */
const HANDLER_METHODS = new Set([
  'get',
  'set',
  'refreshTags',
  'getExpiration',
  'updateTags',
  'expireTags',
]);

/**
 * The handler stores `entry.expire` as the Redis TTL (EX) with no upper bound.
 * Clamp it, but never below `revalidate` (Next expects expire >= revalidate).
 *
 * @param {string} cacheKey
 * @param {Promise<import('next/dist/server/lib/cache-handlers/types').CacheEntry>} pendingEntry
 */
function setWithMaxExpire(cacheKey, pendingEntry) {
  const cappedEntry = pendingEntry.then((entry) => ({
    ...entry,
    expire: Math.min(entry.expire, Math.max(MAX_EXPIRE_SECONDS, entry.revalidate)),
  }));
  return getHandler().set(cacheKey, cappedEntry);
}

module.exports = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop === 'symbol') {
        return undefined;
      }
      if (prop === 'set') {
        return metricsEnabled ? getInstrumented('set', setWithMaxExpire) : setWithMaxExpire;
      }
      const value = getHandler()[prop];
      if (typeof value !== 'function') {
        return value;
      }
      if (metricsEnabled && HANDLER_METHODS.has(prop)) {
        return getInstrumented(prop, value.bind(getHandler()));
      }
      return value.bind(getHandler());
    },
    has(_target, prop) {
      return typeof prop === 'string' && HANDLER_METHODS.has(prop);
    },
  }
);
