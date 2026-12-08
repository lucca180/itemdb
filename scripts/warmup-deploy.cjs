/* eslint-disable no-console */
/**
 * Pre-switch deploy warmup for blue/green PM2 clusters.
 *
 * 1. Polls `http://127.0.0.1:<port>/api/health/ready` using fresh TCP connections
 *    (`agent: false`, `Connection: close`) so PM2 cluster round-robin reaches every worker,
 *    waiting until all workers report their Redis Cache Components tag maps ready (`isSetUp`).
 * 2. Requests the Home in both locales (`/` and `/pt`) sequentially, draining the full
 *    response stream so Next.js Suspense boundaries finish populating `'use cache'` in Redis
 *    DB 2 (`itemdb:cc:<buildId>:`) and the shared `.next` page cache before Nginx switches.
 *
 * Usage:
 *   node scripts/warmup-deploy.cjs --port 4001 --workers 5
 */
const http = require('node:http');

const USER_AGENT = 'itemdb-deploy-warmup';

const DEFAULT_ROUTES = [
  { path: '/', acceptLanguage: 'en' },
  { path: '/pt', acceptLanguage: 'pt-BR,pt;q=0.9' },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Performs a single HTTP GET against 127.0.0.1:<port> without keep-alive or redirects,
 * draining the full body so streamed Server Components complete.
 *
 * @param {{
 *   port: number,
 *   path: string,
 *   headers?: Record<string, string>,
 *   timeoutMs?: number,
 *   hostname?: string,
 *   httpRequest?: typeof http.request,
 * }} options
 * @returns {Promise<{ status: number, headers: import('node:http').IncomingHttpHeaders, body: Buffer, durationMs: number }>}
 */
function httpGetOnce({
  port,
  path,
  headers = {},
  timeoutMs = 15_000,
  hostname = '127.0.0.1',
  httpRequest = http.request,
}) {
  const started = performance.now();

  return new Promise((resolve, reject) => {
    let settled = false;
    /** @param {Error} err */
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = httpRequest(
      {
        hostname,
        port,
        path,
        method: 'GET',
        agent: false,
        headers: {
          'User-Agent': USER_AGENT,
          Connection: 'close',
          ...headers,
        },
      },
      (res) => {
        /** @type {Buffer[]} */
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', fail);
        res.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
            durationMs: Math.round(performance.now() - started),
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout after ${timeoutMs}ms on ${path}`));
    });
    req.on('error', fail);
    req.end();
  });
}

/**
 * Waits until `workers` distinct PM2 workers report `ready: true` on `/api/health/ready`,
 * or until `readyTimeoutMs` elapses.
 *
 * @param {{
 *   port: number,
 *   workers: number,
 *   readyTimeoutMs?: number,
 *   pollIntervalMs?: number,
 *   probeTimeoutMs?: number,
 *   requestFn?: typeof httpGetOnce,
 * }} options
 */
async function waitForWorkersReady({
  port,
  workers,
  readyTimeoutMs = 45_000,
  pollIntervalMs = 500,
  probeTimeoutMs = 5_000,
  requestFn = httpGetOnce,
}) {
  const target = Math.max(1, workers);
  const started = performance.now();
  const deadline = started + readyTimeoutMs;

  /** @type {Set<string>} */
  const seenWorkers = new Set();
  /** @type {Set<string>} */
  const readyWorkers = new Set();
  let missingWorkerId = false;
  let lastError = null;

  while (performance.now() < deadline) {
    const burst = Math.max(target, 2);
    const probes = Array.from({ length: burst }, () =>
      requestFn({
        port,
        path: '/api/health/ready',
        timeoutMs: Math.min(probeTimeoutMs, Math.max(500, Math.ceil(deadline - performance.now()))),
      })
        .then((res) => {
          let payload = null;
          try {
            payload = JSON.parse(res.body.toString('utf8'));
          } catch {
            return;
          }
          const hasWorkerId = typeof payload?.workerId === 'string' && payload.workerId.length > 0;
          if (!hasWorkerId) missingWorkerId = true;
          const workerId = hasWorkerId ? payload.workerId : 'worker-0';
          seenWorkers.add(workerId);
          if (res.status === 200 && payload?.ready === true) {
            readyWorkers.add(workerId);
          }
        })
        .catch((err) => {
          lastError = err;
        })
    );

    await Promise.all(probes);

    if (readyWorkers.size >= target) {
      return {
        allReady: true,
        readyCount: readyWorkers.size,
        seenCount: seenWorkers.size,
        target,
        elapsedMs: Math.round(performance.now() - started),
        missingWorkerId,
        lastError,
      };
    }

    const remaining = deadline - performance.now();
    if (remaining <= 0) break;
    await sleep(Math.min(pollIntervalMs, remaining));
  }

  return {
    allReady: false,
    readyCount: readyWorkers.size,
    seenCount: seenWorkers.size,
    target,
    elapsedMs: Math.round(performance.now() - started),
    missingWorkerId,
    lastError,
  };
}

/**
 * Warms routes sequentially against 127.0.0.1:<port>. Never throws: failures are reported in
 * the returned result list so a slow or failing route never aborts a deploy.
 *
 * @param {{
 *   port: number,
 *   host?: string,
 *   routes?: Array<{ path: string, acceptLanguage: string }>,
 *   routeTimeoutMs?: number,
 *   requestFn?: typeof httpGetOnce,
 * }} options
 */
async function warmRoutes({
  port,
  host = 'itemdb.com.br',
  routes = DEFAULT_ROUTES,
  routeTimeoutMs = 20_000,
  requestFn = httpGetOnce,
}) {
  const results = [];

  for (const route of routes) {
    try {
      const res = await requestFn({
        port,
        path: route.path,
        timeoutMs: routeTimeoutMs,
        headers: {
          Host: host,
          'Accept-Language': route.acceptLanguage,
        },
      });
      const ok = res.status >= 200 && res.status < 300;
      results.push({
        path: route.path,
        ok,
        status: res.status,
        location: typeof res.headers.location === 'string' ? res.headers.location : undefined,
        bytes: res.body.length,
        durationMs: res.durationMs,
      });
    } catch (error) {
      results.push({
        path: route.path,
        ok: false,
        status: 0,
        bytes: 0,
        durationMs: 0,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @param {string} name */
  const readFlag = (name) => {
    const idx = argv.indexOf(name);
    if (idx === -1 || idx + 1 >= argv.length) return undefined;
    return argv[idx + 1];
  };

  const toPositiveInt = (raw, fallback) => {
    const parsed = Number.parseInt(raw || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  };

  return {
    port: toPositiveInt(readFlag('--port') ?? process.env.TARGET_PORT, 4000),
    workers: toPositiveInt(readFlag('--workers') ?? process.env.WARMUP_WORKERS, 5),
    host: readFlag('--host') ?? process.env.WARMUP_HOST ?? 'itemdb.com.br',
    readyTimeoutMs: toPositiveInt(readFlag('--ready-timeout-ms'), 45_000),
    routeTimeoutMs: toPositiveInt(readFlag('--route-timeout-ms'), 20_000),
  };
}

async function main() {
  const config = parseArgs(process.argv.slice(2));
  const totalStart = performance.now();

  const readiness = await waitForWorkersReady({
    port: config.port,
    workers: config.workers,
    readyTimeoutMs: config.readyTimeoutMs,
  });

  if (readiness.allReady) {
    console.log(
      `[warmup] workers ready: ${readiness.readyCount}/${readiness.target} (${readiness.elapsedMs}ms)`
    );
  } else {
    const note = readiness.missingWorkerId ? ' (missing workerId in /api/health/ready)' : '';
    console.warn(
      `[warmup] workers ready: ${readiness.readyCount}/${readiness.target}` +
        ` (seen ${readiness.seenCount}) after ${readiness.elapsedMs}ms${note} — continuing`
    );
  }

  const routeResults = await warmRoutes({
    port: config.port,
    host: config.host,
    routeTimeoutMs: config.routeTimeoutMs,
  });

  let okCount = 0;
  for (const r of routeResults) {
    if (r.ok) {
      okCount++;
      const kb = (r.bytes / 1024).toFixed(1);
      console.log(`[warmup] ${r.status} ${r.path} (${r.durationMs}ms, ${kb}KB)`);
    } else if (r.error) {
      console.warn(`[warmup] WARN ${r.path}: ${r.error}`);
    } else {
      const extra = r.location ? ` -> ${r.location}` : '';
      console.warn(`[warmup] WARN ${r.status} ${r.path}${extra} (${r.durationMs}ms)`);
    }
  }

  const totalMs = Math.round(performance.now() - totalStart);
  console.log(`[warmup] done: ${okCount}/${routeResults.length} routes warmed in ${totalMs}ms`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('[warmup] Unexpected error:', error);
    // Warmup is best-effort; never fail the deploy after /api/health already passed.
    process.exit(0);
  });
}

module.exports = {
  DEFAULT_ROUTES,
  httpGetOnce,
  parseArgs,
  waitForWorkersReady,
  warmRoutes,
};
