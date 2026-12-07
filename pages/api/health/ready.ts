import type { NextApiRequest, NextApiResponse } from 'next';

const CACHE_READY_SYMBOL = Symbol.for('itemdb.cacheComponentsReady');

function isRedisCacheHandlerEnabled() {
  return (
    process.env.NEXT_REDIS_CACHE_HANDLER === '1' &&
    process.env.NODE_ENV !== 'development' &&
    Boolean(process.env.REDIS_HOST && process.env.REDIS_PASSWORD)
  );
}

function isLoopbackAddress(addr: string | undefined): boolean {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isLoopbackRequest(req: NextApiRequest) {
  if (req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.headers['forwarded']) {
    return false;
  }

  if (!isLoopbackAddress(req.socket?.remoteAddress)) return false;

  // Next.js's BaseServer populates `x-forwarded-for ??= socket.remoteAddress` before
  // invoking API routes, so direct loopback requests arrive with `x-forwarded-for: 127.0.0.1`
  // (or `::1` / `::ffff:127.0.0.1`). Allow it only when absent or when every hop is loopback.
  const rawForwarded = req.headers['x-forwarded-for'];
  if (rawForwarded !== undefined) {
    const hops = (Array.isArray(rawForwarded) ? rawForwarded.join(',') : rawForwarded)
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    if (hops.length === 0 || !hops.every(isLoopbackAddress)) return false;
  }

  return true;
}

export default function handle(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');

  const cacheEnabled = isRedisCacheHandlerEnabled();
  const checker = (globalThis as Record<symbol, unknown>)[CACHE_READY_SYMBOL];
  const cacheLoaded = typeof checker === 'function';
  const cacheReady = !cacheEnabled ? true : cacheLoaded ? Boolean(checker()) : false;
  const ready = cacheReady;

  return res.status(ready ? 200 : 503).json({
    ok: ready,
    ready,
    cache: {
      enabled: cacheEnabled,
      loaded: cacheLoaded,
      ready: cacheReady,
    },
    buildId: process.env.BUILD_ID ?? null,
    ...(isLoopbackRequest(req) ? { workerId: String(process.pid) } : {}),
  });
}
