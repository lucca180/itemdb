/**
 * Aggregated Sentry metrics for the Cache Components handler (cache/components-handler.cjs).
 *
 * One metric per operation would cost Sentry quota in proportion to traffic (Sentry bills
 * metrics by volume). Each worker counts in memory instead and sends one summary per window:
 * every minute during the first 10 minutes of the process (deploy warmup), every 5 minutes after.
 *
 * Metrics:
 * - `cache.cc.ready` (ms): from handler creation until both tag maps (SyncedMap) finished their
 *   initial load. Once per worker. Every handler call waits for this before touching Redis.
 * - `cache.cc.ops` (count): operations in the window, by `op` / `result` / `phase`.
 * - `cache.cc.duration_p99` and `cache.cc.duration_max` (ms): per `op` / `phase` in the window.
 *   The p99 is the upper bound of a fixed duration bucket (approximate).
 *
 * `result`: `get` → `hit` | `miss` | `slow_miss`; other ops → `ok` | `slow` | `error`.
 * "slow" means the call took at least the handler's timeout (`getTimeoutMs` for reads,
 * `writeTimeoutMs` for writes): the lib returns a miss / gives up waiting in that case,
 * and does not tell the caller why.
 */

const WARMUP_SECONDS = 10 * 60;
const WARMUP_FLUSH_MS = 60 * 1_000;
const STEADY_FLUSH_MS = 5 * 60 * 1_000;
const READY_POLL_MS = 100;
const READY_GIVE_UP_MS = 10 * 60 * 1_000;

/** Upper bounds (ms) of the duration buckets used for the approximate p99. */
const BUCKETS_MS = [
  1, 2, 5, 10, 25, 50, 100, 250, 500, 750, 1_000, 2_500, 5_000, 10_000, 30_000, 60_000,
];

const WRITE_OPS = new Set(['set', 'updateTags']);

/** @type {typeof import('@sentry/nextjs') | null | undefined} */
let sentry;

/** Loaded on first send, so the module stays cheap when nothing is recorded (e.g. build). */
function getSentry() {
  if (sentry === undefined) {
    try {
      sentry = require('@sentry/nextjs');
    } catch {
      sentry = null;
    }
  }
  return sentry;
}

function currentPhase() {
  return process.uptime() < WARMUP_SECONDS ? 'warmup' : 'steady';
}

/**
 * @typedef {{ count: number }} ResultStats
 * @typedef {{ count: number, max: number, buckets: number[], results: Map<string, ResultStats> }} OpStats
 */

/** Key: `${op}|${phase}` */
/** @type {Map<string, OpStats>} */
let currentWindow = new Map();

/** @type {ReturnType<typeof setTimeout> | undefined} */
let flushTimer;

function scheduleFlush() {
  if (flushTimer) return;
  const delay = currentPhase() === 'warmup' ? WARMUP_FLUSH_MS : STEADY_FLUSH_MS;
  flushTimer = setTimeout(() => {
    flushTimer = undefined;
    flush();
    scheduleFlush();
  }, delay);
  // Never keep a process (build, tests, shutdown) alive just to send metrics.
  flushTimer.unref?.();
}

/**
 * @param {string} op
 * @param {string} result
 * @param {number} durationMs
 */
function record(op, result, durationMs) {
  const key = `${op}|${currentPhase()}`;
  let stats = currentWindow.get(key);
  if (!stats) {
    stats = {
      count: 0,
      max: 0,
      buckets: new Array(BUCKETS_MS.length + 1).fill(0),
      results: new Map(),
    };
    currentWindow.set(key, stats);
  }
  stats.count++;
  if (durationMs > stats.max) stats.max = durationMs;

  let bucket = BUCKETS_MS.findIndex((bound) => durationMs <= bound);
  if (bucket === -1) bucket = BUCKETS_MS.length;
  stats.buckets[bucket]++;

  const resultStats = stats.results.get(result);
  if (resultStats) resultStats.count++;
  else stats.results.set(result, { count: 1 });

  scheduleFlush();
}

/** @param {OpStats} stats */
function approximateP99(stats) {
  const target = Math.ceil(stats.count * 0.99);
  let seen = 0;
  for (let i = 0; i < stats.buckets.length; i++) {
    seen += stats.buckets[i];
    if (seen >= target) {
      // The last bucket has no upper bound: the max is the best estimate there.
      return i < BUCKETS_MS.length ? Math.min(BUCKETS_MS[i], stats.max) : stats.max;
    }
  }
  return stats.max;
}

function flush() {
  if (currentWindow.size === 0) return;
  const toSend = currentWindow;
  currentWindow = new Map();

  const Sentry = getSentry();
  if (!Sentry?.metrics) return;

  for (const [key, stats] of toSend) {
    const [op, phase] = key.split('|');
    for (const [result, { count }] of stats.results) {
      Sentry.metrics.count('cache.cc.ops', count, { attributes: { op, result, phase } });
    }
    const attributes = { op, phase };
    Sentry.metrics.gauge('cache.cc.duration_p99', Math.round(approximateP99(stats)), {
      unit: 'millisecond',
      attributes,
    });
    Sentry.metrics.gauge('cache.cc.duration_max', Math.round(stats.max), {
      unit: 'millisecond',
      attributes,
    });
  }
}

/**
 * @param {string} op
 * @param {unknown} value resolved value of the handler call
 * @param {number} durationMs
 * @param {number} thresholdMs
 */
function classify(op, value, durationMs, thresholdMs) {
  const slow = durationMs >= thresholdMs;
  if (op === 'get') {
    if (value !== undefined) return 'hit';
    return slow ? 'slow_miss' : 'miss';
  }
  return slow ? 'slow' : 'ok';
}

/**
 * Wraps a handler method so every call is counted in the current window.
 *
 * @template {(...args: any[]) => any} F
 * @param {string} op
 * @param {F} fn
 * @param {() => { getTimeoutMs: number, writeTimeoutMs: number }} getTimeouts
 * @returns {F}
 */
function instrument(op, fn, getTimeouts) {
  return /** @type {F} */ (
    function instrumented(/** @type {any[]} */ ...args) {
      const start = performance.now();
      const timeouts = getTimeouts();
      const thresholdMs = WRITE_OPS.has(op) ? timeouts.writeTimeoutMs : timeouts.getTimeoutMs;
      let pending;
      try {
        pending = Promise.resolve(fn(...args));
      } catch (error) {
        record(op, 'error', performance.now() - start);
        throw error;
      }
      return pending.then(
        (value) => {
          const durationMs = performance.now() - start;
          record(op, classify(op, value, durationMs, thresholdMs), durationMs);
          return value;
        },
        (error) => {
          record(op, 'error', performance.now() - start);
          throw error;
        }
      );
    }
  );
}

/**
 * Measures how long the handler takes to load its tag maps (`cache.cc.ready`), by polling
 * the lib's internal `SyncedMap.isSetUp` flags. Polling is independent of the lib's own
 * 30s ready timeout, so slow or retried setups are measured in full.
 *
 * @param {any} handler RedisCacheComponentsHandler instance
 */
function measureReady(handler) {
  const maps = [handler?.revalidatedTagsMap, handler?.sharedTagsMap];
  if (maps.some((map) => !map || typeof map.isSetUp !== 'boolean')) {
    console.warn('[cache] cache.cc.ready not measured: tag maps not found on the handler');
    return;
  }

  const start = performance.now();
  const uptimeAtStart = Math.round(process.uptime());

  /** @param {'ok' | 'timeout'} result */
  const report = (result) => {
    const readyMs = Math.round(performance.now() - start);
    console.warn(
      `[cache] Redis tag maps ${result === 'ok' ? 'ready' : 'still not ready'} after ${readyMs}ms` +
        ` (pid ${process.pid}, handler created at uptime ${uptimeAtStart}s)`
    );
    getSentry()?.metrics?.distribution('cache.cc.ready', readyMs, {
      unit: 'millisecond',
      attributes: { result },
    });
  };

  const timer = setInterval(() => {
    if (maps.every((map) => map.isSetUp)) {
      clearInterval(timer);
      report('ok');
    } else if (performance.now() - start >= READY_GIVE_UP_MS) {
      clearInterval(timer);
      report('timeout');
    }
  }, READY_POLL_MS);
  timer.unref?.();
}

module.exports = {
  instrument,
  measureReady,
};
