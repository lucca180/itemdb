import { decodeSiteToken, verifySessionToken } from '@utils/api/api-utils';
import { expect, test, describe, vi, afterEach, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { apiMiddleware, proxy } from '../../proxy';
import { createSession, redis, redis_setItemCount } from '@utils/api/redis';
import { generateAPIToken } from '@pages/api/auth/token';
import { verifyTurnstileToken } from '@utils/api/turnstile';
import * as Sentry from '@sentry/nextjs';

const API_KEYS = [
  { key_id: 1, api_key: 'valid-key', limit: 1000, active: true },
  { key_id: 2, api_key: 'limited-key', limit: 10, active: true },
  { key_id: 3, api_key: 'inactive-key', limit: 1000, active: false },
];

vi.mock('@utils/prisma', () => ({
  default: {
    apiKeys: {
      findFirst: async ({ where }: { where: { api_key: string; active: boolean } }) =>
        API_KEYS.find((key) => key.api_key === where.api_key && key.active === where.active) ??
        null,
    },
  },
}));

const expectTurnstileFailure = (reason: string) =>
  expect(Sentry.metrics.count).toHaveBeenCalledWith('turnstile.verify_failed', 1, {
    attributes: expect.objectContaining({ reason }),
  });

describe.concurrent('API Access tests', () => {
  test('GET getSession is not a bootstrap skip', async () => {
    const request = new NextRequest('http://localhost/api/v1/users/getSession', {
      method: 'GET',
    });

    const response = await apiMiddleware(request);
    expect(response.status).toBe(401);
  });

  test('POST getSession is a skip route', async () => {
    const request = new NextRequest('http://localhost/api/v1/users/getSession', {
      method: 'POST',
    });

    const response = await apiMiddleware(request);
    expect(response.headers.get('x-itemdb-skip')).toBe('true');
    expect(response.status).toBe(200);
  });

  test('x-itemdb-proof does not grant API access', async () => {
    const request = new NextRequest('http://localhost/api/v1/items', {
      method: 'GET',
      headers: {
        'x-itemdb-proof': 'forged-proof',
      },
    });

    const response = await apiMiddleware(request);
    expect(response.status).toBe(401);
  });

  test('Access Skip API route', async () => {
    const request = new NextRequest('http://localhost/api/v1/items', {
      method: 'POST',
    });

    const response = await apiMiddleware(request);
    expect(response.headers.get('x-itemdb-skip')).toBe('true');
    expect(response.status).toBe(200);
  });

  test('Access Skip API route', async () => {
    const request = new NextRequest('http://localhost/api/v1/tools/album-helper/redirect', {
      method: 'GET',
    });

    const response = await apiMiddleware(request);
    expect(response.headers.get('x-itemdb-skip')).toBe('true');
    expect(response.status).toBe(200);
  });

  test('cache routes skip API auth', async () => {
    const request = new NextRequest('http://localhost/api/cache/preview/alt-styles', {
      method: 'GET',
    });

    const response = await apiMiddleware(request);
    expect(response.headers.get('x-itemdb-skip')).toBe('true');
    expect(response.status).toBe(200);
  });

  test('Access API without token or session', async () => {
    const request = new NextRequest('http://localhost/api/v1/items', {
      method: 'GET',
    });

    const response = await apiMiddleware(request);
    expect(response.status).toBe(401);
  });

  test.each([
    '/api/v1/items/1',
    '/api/v1/items/1.0',
    '/api/v1/items/1.json',
    '/api/v1/lists/match/a/b/x.json',
  ])('a dot in the path does not skip API auth: %s', async (path) => {
    const response = await proxy(new NextRequest(`http://localhost${path}`));
    expect(response.status).toBe(401);
  });

  test('cached images with a file extension still skip API auth', async () => {
    const response = await proxy(new NextRequest('http://localhost/api/cache/preview/abc.png'));
    expect(response.headers.get('x-itemdb-skip')).toBe('true');
    expect(response.status).toBe(200);
  });

  test('public files outside the API are served without auth', async () => {
    const response = await proxy(new NextRequest('http://localhost/logo.png'));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.status).toBe(200);
  });

  describe.concurrent('Session Token tests', async () => {
    let session: string;
    let limit: number;
    let sessionId: string;

    const headers = {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.131 Safari/537.36',
      'sec-fetch-site': 'none',
      'sec-fetch-mode': 'cors',
      'sec-fetch-dest': 'empty',
      'accept-language': 'en-US,en;q=0.9',
      accept: 'application/json',
    };

    test.beforeAll(async () => {
      const sessionData = await createSession();
      session = sessionData.session;
      limit = sessionData.limit;
      sessionId = (await verifySessionToken(session))!.sub!;

      expect(sessionId).toBeDefined();
      expect(session).toBeDefined();
    });

    test.sequential('Access API with session token', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
        headers: { ...headers, 'X-Forwarded-For': sessionId },
      });

      request.cookies.set('idb-session-id', session);

      await redis_setItemCount(sessionId, limit - 1, request as any);

      const response = await apiMiddleware(request);
      expect(response.headers.get('x-itemdb-block')).toBeNull();
      expect(response.status).toBe(200);
    });

    test.sequential('Access API with session token with rate limit', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
        headers: {
          ...headers,
          'X-Forwarded-For': sessionId,
        },
      });

      request.cookies.set('idb-session-id', session);

      await redis_setItemCount(sessionId, 2, request as any);

      const response = await apiMiddleware(request);
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBeDefined();
    });

    test('Access API with invalid session token', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
        headers: headers,
      });

      request.cookies.set('idb-session-id', 'invalid-session');

      const response = await apiMiddleware(request);
      expect(response.status).toBe(401);
    });
  });

  describe.concurrent('API Key tests', async () => {
    let apiToken: string;
    let limitedToken: string;

    test.beforeAll(async () => {
      apiToken = await generateAPIToken('valid-key');
      expect(apiToken).toBeDefined();

      limitedToken = await generateAPIToken('limited-key');
      expect(limitedToken).toBeDefined();
    });

    test('Tokens carry the limit of their API Key', () => {
      expect(decodeSiteToken(apiToken)?.limit).toBe(1000);
      expect(decodeSiteToken(limitedToken)?.limit).toBe(10);
    });

    test('Unknown and inactive API Keys get no token', async () => {
      await expect(generateAPIToken('unknown-key')).rejects.toThrow('Invalid API key');
      await expect(generateAPIToken('inactive-key')).rejects.toThrow('Invalid API key');
    });

    test('Access API with Valid API Key', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
      });

      request.headers.set('x-itemdb-token', apiToken);

      const response = await apiMiddleware(request);
      expect(response.headers.get('x-itemdb-block')).toBeNull();
      expect(response.status).toBe(200);
    });

    test('Access API with API Key with rate limit', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
      });

      request.headers.set('x-itemdb-token', limitedToken);

      // the first request of a key only creates its counter, so start it at the limit
      const { sub, limit } = decodeSiteToken(limitedToken)!;
      await redis!.set(`apiKey:${sub}`, limit!);

      const response = await apiMiddleware(request);
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBeDefined();
    });

    test('Access API with invalid API Key', async () => {
      const request = new NextRequest('http://localhost/api/v1/items', {
        method: 'GET',
      });

      request.headers.set('x-itemdb-token', 'not-a-token');

      const response = await apiMiddleware(request);
      expect(response.status).toBe(401);
    });
  });
});

describe('Turnstile siteverify', () => {
  beforeEach(() => {
    vi.spyOn(Sentry.metrics, 'count').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  test('skips verification in non-production when secret is unset', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    await expect(verifyTurnstileToken(undefined)).resolves.toBe(true);
  });

  test('skips verification in non-production even when a secret is set', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');
    await expect(verifyTurnstileToken(undefined)).resolves.toBe(true);
  });

  test('skips verification in production when secret is unset', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', '');
    await expect(verifyTurnstileToken(undefined)).resolves.toBe(true);
  });

  test('accepts a successful siteverify with matching action', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          action: 'get-session',
        }),
      }))
    );

    await expect(verifyTurnstileToken('ok-token', '1.1.1.1')).resolves.toBe(true);
  });

  test('rejects an invalid or mismatched action token', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          action: 'other',
        }),
      }))
    );

    await expect(verifyTurnstileToken('ok-token')).resolves.toBe(false);
    expectTurnstileFailure('action-mismatch');
  });

  test('records Cloudflare error-codes when siteverify fails', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, 'error-codes': ['timeout-or-duplicate'] }),
      }))
    );

    await expect(verifyTurnstileToken('ok-token', '2001:db8::1')).resolves.toBe(false);
    expect(Sentry.metrics.count).toHaveBeenCalledWith('turnstile.verify_failed', 1, {
      attributes: { reason: 'timeout-or-duplicate', ip_version: 'ipv6' },
    });
  });

  test('records a missing token in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');

    await expect(verifyTurnstileToken(undefined)).resolves.toBe(false);
    expectTurnstileFailure('missing-token');
  });

  test('rejects a non-OK siteverify response', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({ success: false }),
      }))
    );

    await expect(verifyTurnstileToken('ok-token')).resolves.toBe(false);
    expectTurnstileFailure('http-503');
  });
});
