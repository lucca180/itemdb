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
 *
 * Event loop of the worker (same windows, see `startEventLoopMonitor`):
 * - `eventloop.delay_p99` and `eventloop.delay_max` (ms): how late timers ran in the window.
 * - `eventloop.utilization` (ratio): share of the window the loop spent running code.
 * - `eventloop.stalls` (count): loop blocked ≥ 100 ms (`over: 100ms`) and ≥ the Redis get timeout
 *   (`over: timeout`). The lib's deadlines are timers, so a stall past the timeout makes Redis
 *   calls time out even when Redis already replied.
 * Stalls ≥ 1 s are also logged with the pid, to line them up with the Redis timeouts in the
 * PM2 logs, and with the requests that were open during the stall (see `trackRequests`).
 */

const diagnosticsChannel = require('node:diagnostics_channel');
const { monitorEventLoopDelay } = require('node:perf_hooks');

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
  flushEventLoop();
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

/** Sampling interval of Node's delay histogram (ms). Its samples include this interval. */
const DELAY_RESOLUTION_MS = 20;
/** Interval of the stall check (ms): a tick this much later than planned is a stall. */
const STALL_CHECK_MS = 100;
const STALL_MIN_MS = 100;
const STALL_LOG_MS = 1_000;

/**
 * @typedef {{
 *   histogram: import('node:perf_hooks').IntervalHistogram,
 *   lastUtilization: import('node:perf_hooks').EventLoopUtilization,
 *   timeoutMs: number,
 *   stalls: number,
 *   stallsOverTimeout: number,
 * }} EventLoopState
 */

/** @type {EventLoopState | undefined} */
let eventLoop;

/**
 * Starts measuring this worker's event loop. Once per process; later calls do nothing.
 *
 * @param {number} timeoutMs Redis get timeout of the handler: stalls at least this long are
 *   counted apart (`over: timeout`).
 */
function startEventLoopMonitor(timeoutMs) {
  if (eventLoop) return;

  const histogram = monitorEventLoopDelay({ resolution: DELAY_RESOLUTION_MS });
  histogram.enable();
  eventLoop = {
    histogram,
    lastUtilization: performance.eventLoopUtilization(),
    timeoutMs,
    stalls: 0,
    stallsOverTimeout: 0,
  };
  const state = eventLoop;

  let expected = performance.now() + STALL_CHECK_MS;
  const timer = setInterval(() => {
    const now = performance.now();
    const lagMs = now - expected;
    expected = now + STALL_CHECK_MS;
    if (lagMs < STALL_MIN_MS) return;

    state.stalls++;
    if (lagMs >= state.timeoutMs) state.stallsOverTimeout++;
    if (lagMs >= STALL_LOG_MS) {
      // The tick was due at `now - lagMs`, and the loop was free one interval before that.
      const during = describeRequestsSince(now - lagMs - STALL_CHECK_MS, now);
      console.warn(
        `[eventloop] blocked for ${Math.round(lagMs)}ms (pid ${process.pid})` +
          (during ? ` during: ${during}` : '')
      );
    }
  }, STALL_CHECK_MS);
  timer.unref?.();

  trackRequests();
  scheduleFlush();
}

/** Requests listed in a stall line, oldest first; the rest are counted. */
const STALL_LOG_MAX_REQUESTS = 5;
/** Finished requests kept for the stall lines (the request that blocked often ends right after). */
const FINISHED_KEEP_MS = 10_000;
const FINISHED_KEEP_MAX = 200;

/**
 * @typedef {{
 *   method: string,
 *   path: string,
 *   action: string | undefined,
 *   start: number,
 *   end: number | undefined,
 * }} TrackedRequest
 */

/** @type {Set<TrackedRequest>} */
const openRequests = new Set();
/** @type {TrackedRequest[]} */
let finishedRequests = [];
let trackingRequests = false;

/**
 * Keeps the requests this worker is serving, from Node's `http.server.request.start`
 * diagnostics channel, so a stall line can say which pages were rendering. Only the path is
 * kept: query strings can carry login tokens and emails. Server actions are named by the first
 * characters of their `next-action` id.
 */
function trackRequests() {
  if (trackingRequests) return;
  trackingRequests = true;

  diagnosticsChannel.subscribe('http.server.request.start', (message) => {
    const { request, response } = /** @type {{ request: any, response: any }} */ (message);
    const url = typeof request.url === 'string' ? request.url : '';
    const action = request.headers?.['next-action'];
    /** @type {TrackedRequest} */
    const tracked = {
      method: request.method ?? '?',
      path: url.split('?')[0] || '/',
      action: typeof action === 'string' ? action.slice(0, 8) : undefined,
      start: performance.now(),
      end: undefined,
    };
    openRequests.add(tracked);
    // `close` also fires when the client aborts, which `finish` doesn't.
    response.once('close', () => {
      tracked.end = performance.now();
      openRequests.delete(tracked);
      finishedRequests.push(tracked);
      if (finishedRequests.length > FINISHED_KEEP_MAX) {
        finishedRequests = finishedRequests.slice(-FINISHED_KEEP_MAX);
      }
    });
  });
}

/**
 * Requests open at any point of [from, to], oldest first, as
 * `GET /pt/item/x (2.3s)` (still open, age at `to`) or `... (1.1s, ended)`.
 *
 * @param {number} from performance.now() time
 * @param {number} to performance.now() time
 */
function describeRequestsSince(from, to) {
  finishedRequests = finishedRequests.filter(
    (r) => /** @type {number} */ (r.end) >= to - FINISHED_KEEP_MS
  );
  const during = [
    ...finishedRequests.filter((r) => /** @type {number} */ (r.end) >= from && r.start <= to),
    ...openRequests,
  ].sort((a, b) => a.start - b.start);
  if (!during.length) return '';

  const listed = during.slice(0, STALL_LOG_MAX_REQUESTS).map((r) => {
    const seconds = (((r.end ?? to) - r.start) / 1000).toFixed(1);
    const action = r.action ? ` [action ${r.action}]` : '';
    return `${r.method} ${r.path}${action} (${seconds}s${r.end === undefined ? '' : ', ended'})`;
  });
  const more = during.length - listed.length;
  return listed.join(', ') + (more > 0 ? ` +${more} more` : '');
}

/** Nanoseconds from the histogram → ms of delay beyond the sampling interval. */
function delayMs(/** @type {number} */ nanoseconds) {
  return Math.max(0, Math.round(nanoseconds / 1e6 - DELAY_RESOLUTION_MS));
}

function flushEventLoop() {
  if (!eventLoop) return;
  const { histogram } = eventLoop;
  const utilization = performance.eventLoopUtilization(eventLoop.lastUtilization).utilization;
  eventLoop.lastUtilization = performance.eventLoopUtilization();
  const samples = histogram.count;
  const p99 = delayMs(histogram.percentile(99));
  const max = delayMs(histogram.max);
  const { stalls, stallsOverTimeout } = eventLoop;
  histogram.reset();
  eventLoop.stalls = 0;
  eventLoop.stallsOverTimeout = 0;

  const Sentry = getSentry();
  if (!Sentry?.metrics) return;

  const attributes = { phase: currentPhase() };
  if (samples > 0) {
    Sentry.metrics.gauge('eventloop.delay_p99', p99, { unit: 'millisecond', attributes });
    Sentry.metrics.gauge('eventloop.delay_max', max, { unit: 'millisecond', attributes });
  }
  Sentry.metrics.gauge('eventloop.utilization', Math.round(utilization * 1000) / 1000, {
    unit: 'ratio',
    attributes,
  });
  if (stalls > 0) {
    Sentry.metrics.count('eventloop.stalls', stalls, {
      attributes: { ...attributes, over: '100ms' },
    });
  }
  if (stallsOverTimeout > 0) {
    Sentry.metrics.count('eventloop.stalls', stallsOverTimeout, {
      attributes: { ...attributes, over: 'timeout' },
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
  startEventLoopMonitor,
};
