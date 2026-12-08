import { EventEmitter } from 'node:events';
import type http from 'node:http';
import { createRequire } from 'node:module';
import type { NextApiRequest, NextApiResponse } from 'next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import readyHandler from '@pages/api/health/ready';

const require = createRequire(import.meta.url);
const warmup = require('../../scripts/warmup-deploy.cjs') as {
  DEFAULT_ROUTES: Array<{ path: string; acceptLanguage: string }>;
  httpGetOnce: (opts: {
    port: number;
    path: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
    httpRequest?: (...args: any[]) => any;
  }) => Promise<{
    status: number;
    headers: http.IncomingHttpHeaders;
    body: Buffer;
    durationMs: number;
  }>;
  parseArgs: (argv: string[]) => {
    port: number;
    workers: number;
    host: string;
    readyTimeoutMs: number;
    routeTimeoutMs: number;
  };
  waitForWorkersReady: (opts: {
    port: number;
    workers: number;
    readyTimeoutMs?: number;
    pollIntervalMs?: number;
    probeTimeoutMs?: number;
    requestFn?: (opts: { port: number; path: string; timeoutMs?: number }) => Promise<{
      status: number;
      headers: http.IncomingHttpHeaders;
      body: Buffer;
      durationMs: number;
    }>;
  }) => Promise<{
    allReady: boolean;
    readyCount: number;
    seenCount: number;
    target: number;
    elapsedMs: number;
    missingWorkerId: boolean;
  }>;
  warmRoutes: (opts: {
    port: number;
    host?: string;
    routes?: Array<{ path: string; acceptLanguage: string }>;
    routeTimeoutMs?: number;
    requestFn?: (opts: {
      port: number;
      path: string;
      headers?: Record<string, string>;
      timeoutMs?: number;
    }) => Promise<{
      status: number;
      headers: http.IncomingHttpHeaders;
      body: Buffer;
      durationMs: number;
    }>;
  }) => Promise<
    Array<{
      path: string;
      ok: boolean;
      status: number;
      location?: string;
      bytes: number;
      durationMs: number;
      error?: string;
    }>
  >;
};

const CACHE_READY_SYMBOL = Symbol.for('itemdb.cacheComponentsReady');

function createMockReqRes(options?: { remoteAddress?: string; headers?: Record<string, string> }) {
  const req = {
    headers: options?.headers ?? {},
    socket: { remoteAddress: options?.remoteAddress ?? '127.0.0.1' },
  } as unknown as NextApiRequest;

  let statusCode = 200;
  let jsonBody: unknown;
  const setHeader = vi.fn();

  const res = {
    setHeader,
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      jsonBody = body;
      return this;
    },
  } as unknown as NextApiResponse;

  return {
    req,
    res,
    getStatus: () => statusCode,
    getBody: () => jsonBody as Record<string, unknown>,
    setHeader,
  };
}

describe('/api/health/ready', () => {
  const savedEnv = {
    NEXT_REDIS_CACHE_HANDLER: process.env.NEXT_REDIS_CACHE_HANDLER,
    NODE_ENV: process.env.NODE_ENV,
    REDIS_HOST: process.env.REDIS_HOST,
    REDIS_PASSWORD: process.env.REDIS_PASSWORD,
  };

  afterEach(() => {
    delete (globalThis as Record<symbol, unknown>)[CACHE_READY_SYMBOL];
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('returns 200 immediately when the Redis cache handler is disabled', () => {
    process.env.NEXT_REDIS_CACHE_HANDLER = '0';
    const { req, res, getStatus, getBody } = createMockReqRes();

    readyHandler(req, res);

    expect(getStatus()).toBe(200);
    expect(getBody()).toMatchObject({
      ok: true,
      ready: true,
      cache: { enabled: false, loaded: false, ready: true },
      workerId: String(process.pid),
    });
  });

  it('returns 503 until the Redis cache handler is loaded and reports ready', () => {
    process.env.NEXT_REDIS_CACHE_HANDLER = '1';
    vi.stubEnv('NODE_ENV', 'production');
    process.env.REDIS_HOST = '127.0.0.1';
    process.env.REDIS_PASSWORD = 'secret';

    try {
      const beforeLoad = createMockReqRes();
      readyHandler(beforeLoad.req, beforeLoad.res);
      expect(beforeLoad.getStatus()).toBe(503);
      expect(beforeLoad.getBody().cache).toEqual({ enabled: true, loaded: false, ready: false });

      let isSetUp = false;
      (globalThis as Record<symbol, unknown>)[CACHE_READY_SYMBOL] = () => isSetUp;

      const syncing = createMockReqRes();
      readyHandler(syncing.req, syncing.res);
      expect(syncing.getStatus()).toBe(503);
      expect(syncing.getBody().cache).toEqual({ enabled: true, loaded: true, ready: false });

      isSetUp = true;
      const ready = createMockReqRes();
      readyHandler(ready.req, ready.res);
      expect(ready.getStatus()).toBe(200);
      expect(ready.getBody().cache).toEqual({ enabled: true, loaded: true, ready: true });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('includes workerId when Next.js populates x-forwarded-for with a loopback address', () => {
    process.env.NEXT_REDIS_CACHE_HANDLER = '0';

    for (const addr of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      const loopback = createMockReqRes({
        remoteAddress: addr,
        headers: { 'x-forwarded-for': addr },
      });
      readyHandler(loopback.req, loopback.res);
      expect(loopback.getBody().workerId).toBe(String(process.pid));
    }
  });

  it('omits workerId for non-loopback or proxied requests', () => {
    process.env.NEXT_REDIS_CACHE_HANDLER = '0';

    const proxied = createMockReqRes({
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    readyHandler(proxied.req, proxied.res);
    expect(proxied.getBody().workerId).toBeUndefined();

    const spoofedChain = createMockReqRes({
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '127.0.0.1, 203.0.113.10' },
    });
    readyHandler(spoofedChain.req, spoofedChain.res);
    expect(spoofedChain.getBody().workerId).toBeUndefined();

    const emptyForwarded = createMockReqRes({
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '' },
    });
    readyHandler(emptyForwarded.req, emptyForwarded.res);
    expect(emptyForwarded.getBody().workerId).toBeUndefined();

    const cloudflare = createMockReqRes({
      remoteAddress: '127.0.0.1',
      headers: { 'cf-connecting-ip': '203.0.113.10', 'x-forwarded-for': '127.0.0.1' },
    });
    readyHandler(cloudflare.req, cloudflare.res);
    expect(cloudflare.getBody().workerId).toBeUndefined();

    const nginxRealIp = createMockReqRes({
      remoteAddress: '127.0.0.1',
      headers: { 'x-real-ip': '203.0.113.10', 'x-forwarded-for': '127.0.0.1' },
    });
    readyHandler(nginxRealIp.req, nginxRealIp.res);
    expect(nginxRealIp.getBody().workerId).toBeUndefined();

    const remote = createMockReqRes({ remoteAddress: '10.0.0.5' });
    readyHandler(remote.req, remote.res);
    expect(remote.getBody().workerId).toBeUndefined();
  });
});

describe('warmup-deploy script', () => {
  it('defaults to warming only the Home in both locales', () => {
    expect(warmup.DEFAULT_ROUTES).toEqual([
      { path: '/', acceptLanguage: 'en' },
      { path: '/pt', acceptLanguage: 'pt-BR,pt;q=0.9' },
    ]);
  });

  it('waits until all expected workerIds report ready', async () => {
    const workers = ['w1', 'w2', 'w3'];
    let calls = 0;

    const result = await warmup.waitForWorkersReady({
      port: 4001,
      workers: 3,
      readyTimeoutMs: 2_000,
      pollIntervalMs: 10,
      requestFn: async () => {
        const idx = calls++;
        const workerId = workers[idx % workers.length];
        // First round reports 503 (syncing), second round reports 200 (ready).
        const ready = idx >= workers.length;
        return {
          status: ready ? 200 : 503,
          headers: {},
          body: Buffer.from(JSON.stringify({ ok: ready, ready, workerId })),
          durationMs: 2,
        };
      },
    });

    expect(result.allReady).toBe(true);
    expect(result.readyCount).toBe(3);
    expect(result.seenCount).toBe(3);
  });

  it('returns allReady=false on timeout instead of throwing', async () => {
    const result = await warmup.waitForWorkersReady({
      port: 4001,
      workers: 5,
      readyTimeoutMs: 60,
      pollIntervalMs: 15,
      requestFn: async () => ({
        status: 503,
        headers: {},
        body: Buffer.from(JSON.stringify({ ok: false, ready: false, workerId: 'w1' })),
        durationMs: 1,
      }),
    });

    expect(result.allReady).toBe(false);
    expect(result.readyCount).toBe(0);
    expect(result.seenCount).toBe(1);
    expect(result.missingWorkerId).toBe(false);
  });

  it('flags missingWorkerId when /api/health/ready omits workerId', async () => {
    const result = await warmup.waitForWorkersReady({
      port: 4001,
      workers: 2,
      readyTimeoutMs: 60,
      pollIntervalMs: 15,
      requestFn: async () => ({
        status: 200,
        headers: {},
        body: Buffer.from(JSON.stringify({ ok: true, ready: true })),
        durationMs: 1,
      }),
    });

    expect(result.allReady).toBe(false);
    expect(result.readyCount).toBe(1);
    expect(result.seenCount).toBe(1);
    expect(result.missingWorkerId).toBe(true);
  });

  it('warms routes sequentially and stays non-fatal on errors or redirects', async () => {
    const order: string[] = [];
    const seenHeaders: Array<Record<string, string> | undefined> = [];

    const results = await warmup.warmRoutes({
      port: 4001,
      host: 'itemdb.com.br',
      requestFn: async ({ path, headers }) => {
        order.push(path);
        seenHeaders.push(headers);
        if (path === '/') {
          return {
            status: 200,
            headers: {},
            body: Buffer.from('<html>home en</html>'),
            durationMs: 120,
          };
        }
        throw new Error('socket hang up');
      },
    });

    expect(order).toEqual(['/', '/pt']);
    expect(seenHeaders[0]).toEqual({ Host: 'itemdb.com.br', 'Accept-Language': 'en' });
    expect(seenHeaders[1]).toEqual({ Host: 'itemdb.com.br', 'Accept-Language': 'pt-BR,pt;q=0.9' });
    expect(results[0]).toMatchObject({ path: '/', ok: true, status: 200 });
    expect(results[1]).toMatchObject({ path: '/pt', ok: false, error: 'socket hang up' });
  });

  it('httpGetOnce sends Host + Connection: close, disables keep-alive, and drains streamed chunks', async () => {
    const calls: Array<Record<string, unknown>> = [];

    const mockHttpRequest = (
      options: Record<string, unknown>,
      onResponse: (
        res: EventEmitter & { statusCode: number; headers: Record<string, string> }
      ) => void
    ) => {
      calls.push(options);
      const req = Object.assign(new EventEmitter(), {
        setTimeout: vi.fn(),
        destroy: vi.fn(),
        end: () => {
          const headers: Record<string, string> =
            options.path === '/stream'
              ? { 'content-type': 'text/html' }
              : { location: 'https://itemdb.com.br/elsewhere' };
          const res = Object.assign(new EventEmitter(), {
            statusCode: options.path === '/stream' ? 200 : 307,
            headers,
          });
          onResponse(res);
          if (options.path === '/stream') {
            res.emit('data', Buffer.from('chunk-1-'));
            setTimeout(() => {
              res.emit('data', Buffer.from('chunk-2'));
              res.emit('end');
            }, 5);
          } else {
            res.emit('end');
          }
        },
      });
      return req;
    };

    const streamed = await warmup.httpGetOnce({
      port: 4001,
      path: '/stream',
      headers: { Host: 'itemdb.com.br' },
      httpRequest: mockHttpRequest,
    });
    expect(streamed.status).toBe(200);
    expect(streamed.body.toString('utf8')).toBe('chunk-1-chunk-2');
    expect(calls[0]).toMatchObject({
      hostname: '127.0.0.1',
      port: 4001,
      path: '/stream',
      agent: false,
      headers: {
        Host: 'itemdb.com.br',
        Connection: 'close',
        'User-Agent': 'itemdb-deploy-warmup',
      },
    });

    const redirected = await warmup.httpGetOnce({
      port: 4001,
      path: '/redirect',
      httpRequest: mockHttpRequest,
    });
    expect(redirected.status).toBe(307);
    expect(redirected.headers.location).toBe('https://itemdb.com.br/elsewhere');
  });

  it('parses CLI flags with fallbacks', () => {
    expect(
      warmup.parseArgs([
        '--port',
        '4001',
        '--workers',
        '5',
        '--host',
        'example.com',
        '--ready-timeout-ms',
        '30000',
        '--route-timeout-ms',
        '10000',
      ])
    ).toEqual({
      port: 4001,
      workers: 5,
      host: 'example.com',
      readyTimeoutMs: 30_000,
      routeTimeoutMs: 10_000,
    });
  });
});
