import type { NextApiRequest, NextApiResponse } from 'next';

const CACHE_READY_SYMBOL = Symbol.for('itemdb.cacheComponentsReady');

function isRedisCacheHandlerEnabled() {
  return (
    process.env.NEXT_REDIS_CACHE_HANDLER === '1' &&
    process.env.NODE_ENV !== 'development' &&
    Boolean(process.env.REDIS_HOST && process.env.REDIS_PASSWORD)
  );
}

function isLoopbackRequest(req: NextApiRequest) {
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']) return false;
  const addr = req.socket?.remoteAddress;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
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
