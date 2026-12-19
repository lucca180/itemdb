import { Redis as RedisRaw } from 'ioredis';
import { NextApiRequest } from 'next/types';
import { NextRequest } from 'next/server';
import {
  decodeSiteToken,
  generateSessionToken,
  normalizeIP,
  verifySessionToken,
} from './api-utils';
import { getClientIp } from '@utils/api/clientIp';
import * as Sentry from '@sentry/nextjs';

const API_CONST = {
  MIN_LIMIT_COUNT: 5000, // maximum items allowed before banning
  LOGGED_LIMIT: 10000, // above but for logged users
  SESSION_EXPIRE: 36 * 60 * 60, // how many seconds before session expires for non-logged (and banned) users
  SESSION_EXPIRE_LOGGED: 14 * 24 * 60 * 60, // same but for logged users
  INITIAL_BAN_SECONDS: 5 * 60, // how many seconds the first ban should last
  MAX_BAN_SECONDS: 3 * 60 * 60, // maximum ban duration in seconds
  BAN_COUNT_RESET_DAYS: 5, // after how many days the ban count should reset
} as const;

export const API_ERROR_CODES = {
  noRedis: 'no-redis',
  invalidKey: 'invalid-key',
  limitExceeded: 'limit-exceeded',
} as const;

// Next.js may bundle this module into separate server chunks; globalThis keeps
// one ioredis connection per logical DB per process (same pattern as prisma.ts).
const globalForRedis = globalThis as unknown as {
  redis: RedisRaw | undefined;
  redisCache: RedisRaw | undefined;
};

/** Fail-open ceiling for cache *reads* — applied at the caller via {@link withRedisTimeout}. */
export const CACHE_REDIS_READ_TIMEOUT_MS = 200;

/**
 * Race a Redis read against a short timeout. Resolves to `null` on timeout or
 * error so callers can fail open without stalling the request. Writes should
 * not use this — they are fire-and-forget / off the hot path.
 */
export async function withRedisTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = CACHE_REDIS_READ_TIMEOUT_MS
): Promise<T | null> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch (error) {
    console.error('redis read error', error);
    return null;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

const redisOpts =
  process.env.NODE_ENV !== 'development' &&
  process.env.REDIS_PORT &&
  process.env.REDIS_HOST &&
  process.env.REDIS_PASSWORD
    ? {
        port: Number(process.env.REDIS_PORT),
        host: process.env.REDIS_HOST,
        password: process.env.REDIS_PASSWORD,
        enableAutoPipelining: true,
      }
    : null;

export const redis =
  globalForRedis.redis ??
  (redisOpts ? (globalForRedis.redis = new RedisRaw(redisOpts)) : undefined);

/**
 * ItemV2 HTTP cache + auth-user cache — same Redis host, logical DB 1 (rate
 * limit stays on DB 0). Read callers enforce fail-open via {@link withRedisTimeout}.
 */
export const redisCache =
  globalForRedis.redisCache ??
  (redisOpts ? (globalForRedis.redisCache = new RedisRaw({ ...redisOpts, db: 1 })) : undefined);

export const createSession = async (logged = false) => {
  const { LOGGED_LIMIT, MIN_LIMIT_COUNT, SESSION_EXPIRE, SESSION_EXPIRE_LOGGED } = API_CONST;

  const limit = logged ? LOGGED_LIMIT : MIN_LIMIT_COUNT;
  const expires = logged ? SESSION_EXPIRE_LOGGED : SESSION_EXPIRE;

  const session = await generateSessionToken(limit, expires);

  return {
    session: session,
    expires: expires,
    limit: limit,
  };
};

export const checkSession = async (sessionToken: string) => {
  const payload = await verifySessionToken(sessionToken);
  if (!payload || !payload.sub) return false;

  return payload.sub;
};

export const checkBan = async (ip?: string) => {
  if (!redis) return;
  ip = ip ? normalizeIP(ip) : undefined;
  if (!ip) return;
  const isBanned = await redis.get(`ban:${ip}`);

  if (isBanned) throw API_ERROR_CODES.limitExceeded;

  return;
};

export const getBanTTL = async (ip: string) => {
  if (!redis) return 0;
  const ttl = await redis.ttl(`ban:${ip}`);
  return ttl > 0 ? ttl : 0;
};

/**
 * Increments the per-IP item quota (may ban the IP).
 * Routes that call this MUST match ITEM_QUOTA_ROUTES in
 * `@utils/api/itemQuotaRoutes` so proxy.ts can early-reject banned IPs.
 * Coverage is enforced by tests/api/item-quota-routes.guard.test.ts.
 */
export const redis_setDataCount = async (count: number, req: NextApiRequest) => {
  return redis_setItemCount(getClientIp(req), count, req);
};

/**
 * v2 App Router quota entry (same rules as `redis_setDataCount`).
 * Call only for Prisma-backed items — cache hits should pass count=0 / skip.
 * Routes that call this MUST match ITEM_QUOTA_ROUTES in
 * `@utils/api/itemQuotaRoutes` so proxy.ts can early-reject banned IPs.
 * Coverage is enforced by tests/api/item-quota-routes.guard.test.ts.
 */
export async function trackItemQuota(count: number, request: NextRequest): Promise<void> {
  return redis_setItemCount(getClientIp(request), count, request);
}

/** `NextRequest` (App Router / Edge) already parses headers/cookies/URL — `NextApiRequest` (Pages) hasn't. */
function isNextRequest(req: NextApiRequest | NextRequest): req is NextRequest {
  return req.headers instanceof Headers;
}

export const redis_setItemCount = async (
  ip: string | null | undefined,
  itemCount: number,
  req: NextApiRequest | NextRequest
) => {
  const edge = isNextRequest(req);
  const apiToken = edge
    ? (req.headers.get('x-itemdb-token') ?? undefined)
    : firstHeaderValue(req.headers['x-itemdb-token']);
  const sessionCookie = edge
    ? req.cookies.get('idb-session-id')?.value
    : req.cookies['idb-session-id'];

  return countItems(ip, itemCount, { apiToken, sessionCookie });
};

/**
 * Quota core. Callers choose which credentials count: server actions are not public API, so
 * they never pass `apiToken` (see `@utils/api/actionQuota`).
 */
export const countItems = async (
  ip: string | null | undefined,
  itemCount: number,
  { apiToken, sessionCookie }: { apiToken?: string; sessionCookie?: string }
) => {
  try {
    if (!ip || !itemCount || !redis) return;

    if (apiToken) return incrementApiKey(apiToken, itemCount);

    let limit = API_CONST.MIN_LIMIT_COUNT as number;

    ip = normalizeIP(ip);

    if (!ip) return;
    const banCount = Number((await redis.get(`bCount:${ip}`)) || '0');

    if (sessionCookie) {
      const sessionData = await verifySessionToken(sessionCookie);

      if (sessionData && sessionData.limit) {
        limit = Math.max(sessionData.limit, limit);
      }

      // reduce limit based on ban count
      if (banCount > 0) {
        const ratio = Math.max(0.4, 1 - (banCount / 13) ** 2);
        limit = Math.max(Math.floor(limit * ratio), 1);
      }
    }

    const newVal = await redis.incrby(ip, itemCount);

    if (newVal >= limit) {
      const isBanned = await redis.get(`ban:${ip}`);
      if (isBanned) return;

      const base = Number(banCount + 1) ** 2 * API_CONST.INITIAL_BAN_SECONDS;
      const jitter = Math.floor(base * (0.8 + Math.random() * 0.4));

      const ttl = Math.min(jitter, API_CONST.MAX_BAN_SECONDS);

      await redis
        .multi()
        .set(`ban:${ip}`, newVal, 'EX', ttl)
        .incr(`bCount:${ip}`)
        .expire(`bCount:${ip}`, API_CONST.BAN_COUNT_RESET_DAYS * 24 * 60 * 60)
        .expire(ip, Math.min(ttl, 30 * 60))
        .exec();

      return;
    }

    await redis.expire(ip, 30 * 60);
  } catch (e) {
    console.error('redis_setItemCount error', e);
  }
};

// ------- api token ------- //

export type ApiTokenContext = {
  ip?: string;
  path?: string;
};

function recordApiKeyUse(
  keyId: string | number,
  ctx?: ApiTokenContext & { requests?: number; dataPoints?: number }
) {
  void import('./apiKeyTelemetry')
    .then((telemetry) => {
      telemetry.trackApiKeyTelemetry({
        keyId,
        ip: ctx?.ip,
        path: ctx?.path,
        requests: ctx?.requests,
        dataPoints: ctx?.dataPoints,
      });
    })
    .catch((e) => {
      console.error('api key telemetry error', e);
    });
}

export const checkApiToken = async (token: string, ctx?: ApiTokenContext) => {
  if (!redis) throw API_ERROR_CODES.noRedis;
  if (!token) throw API_ERROR_CODES.invalidKey;

  // we already validated the token in middleware,
  // so we can just decode it here
  const payload = decodeSiteToken(token);

  if (!payload || !payload.sub || payload.limit === undefined || payload.limit === null)
    throw API_ERROR_CODES.invalidKey;

  const keyId = payload.sub;
  const limit = Number(payload.limit);

  if (Number.isNaN(limit)) throw API_ERROR_CODES.invalidKey;

  if (limit === -1) {
    recordApiKeyUse(keyId, ctx);
    return true; // unlimited key
  }

  const keyData = await redis.get(`apiKey:${keyId}`);

  if (keyData && !isNaN(Number(keyData))) {
    if (Number(keyData) >= limit) {
      recordApiKeyUse(keyId, ctx);
      throw API_ERROR_CODES.limitExceeded;
    }

    recordApiKeyUse(keyId, ctx);
    return true;
  }

  await redis.set(`apiKey:${keyId}`, 0, 'EX', 30 * 60);
  recordApiKeyUse(keyId, ctx);

  return true;
};

const incrementApiKey = async (token: string | null | undefined, incrementBy: number) => {
  if (!token || !redis) return;

  const payload = decodeSiteToken(token);
  if (!payload || !payload.sub || payload.limit === undefined || payload.limit === null) {
    throw API_ERROR_CODES.invalidKey;
  }
  const keyId = payload.sub;
  const limit = Number(payload.limit);

  if (Number.isNaN(limit)) {
    throw API_ERROR_CODES.invalidKey;
  }

  await redis
    .multi()
    .incrby(`apiKey:${keyId}`, incrementBy)
    .expire(`apiKey:${keyId}`, 120 * 60)
    .exec();

  Sentry.metrics.count('api.data_points', incrementBy, {
    attributes: {
      api_key_id: String(keyId),
    },
  });

  recordApiKeyUse(keyId, { requests: 0, dataPoints: incrementBy });

  return;
};

export const getKeyTTL = async (token: string) => {
  if (!token || !redis) return 0;
  const payload = decodeSiteToken(token);
  if (!payload || !payload.sub) return 0;
  const keyId = payload.sub;
  const ttl = await redis.ttl(`apiKey:${keyId}`);
  return ttl > 0 ? ttl : 0;
};

/** `NextApiRequest` headers can be a single value or an array (multi-value headers). */
function firstHeaderValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
