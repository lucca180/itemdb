import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
import { getClientIp } from '@utils/api/clientIp';
import * as Redis from '@utils/api/redis';
import { isLikelyBrowser, normalizeIP, verifyApiToken } from '@utils/api/api-utils';
import * as Sentry from '@sentry/nextjs';
import createIntlMiddleware from 'next-intl/middleware';
import { getCookieLocaleRedirect, getCurrentPath, LOCALE_COOKIE_NAME } from '@utils/locales';
import {
  createForwardedContext,
  finalizeApiResponse,
  finalizePageResponse,
  stripLocaleSetCookie,
} from '@utils/api/proxy';
import { checkSession } from '@utils/api/redis';
import { isItemQuotaRoute } from '@utils/api/itemQuotaRoutes';
import { routing } from './i18n/routing';

const handleI18nRouting = createIntlMiddleware(routing);

const API_SKIPS = {
  GET: [
    /^\/api\/auth.*$/,
    /^\/api\/widget.*$/,
    /^\/api\/build-id.*$/,
    /^\/api\/v1\/tools\/album-helper\/redirect$/,
    /^\/api\/public-data\/.*$/,
    /^\/api\/health$/,
    /^\/api\/health\/db$/,
    /^\/api\/health\/ready$/,
    /^\/api\/cache.*$/,
    /^\/api\/v2\/restock\/\d+\/practice$/,
  ],
  POST: [
    /^\/api\/auth.*$/,
    /^\/api\/v1\/prices$/,
    /^\/api\/v1\/trades$/,
    /^\/api\/v1\/items$/,
    /^\/api\/v1\/items\/open$/,
    /^\/api\/v1\/lists\/import-session$/,
    /^\/api\/internal\/revalidate$/,
    /^\/api\/v1\/users\/getSession$/,
  ],
} as const;

const PUBLIC_FILE = /\.(.*)$/;

const skipAPIMiddleware = process.env.SKIP_API_MIDDLEWARE === 'true';
const MAINTENANCE_MODE = process.env.MAINTENANCE_MODE === 'true';

const isDev = process.env.NODE_ENV === 'development';

export const config = {
  matcher: ['/api/:path*', '/:path*'],
};

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/_next') || PUBLIC_FILE.test(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  if (MAINTENANCE_MODE) {
    return NextResponse.rewrite(new URL('/maintenance', request.url), { status: 503 });
  }

  if (request.nextUrl.pathname.startsWith('/api/')) {
    if (skipAPIMiddleware) return NextResponse.next();

    return apiMiddleware(request);
  }

  const startTime = Date.now();

  const cookieLocaleRedirect = getCookieLocaleRedirect({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    cookieLocale: request.cookies.get(LOCALE_COOKIE_NAME)?.value,
    secFetchDest: request.headers.get('sec-fetch-dest'),
  });

  if (cookieLocaleRedirect) {
    return finalizePageResponse(NextResponse.redirect(new URL(cookieLocaleRedirect, request.url)), {
      startTime,
    });
  }

  const currentPath = getCurrentPath(request.nextUrl.pathname, request.nextUrl.search);
  const pageRequestHeaders = new Headers(request.headers);
  pageRequestHeaders.set('x-itemdb-current-path', currentPath);
  // API keys are only valid on `/api/`: never forward them to pages / server actions.
  pageRequestHeaders.delete('x-itemdb-token');

  const intlRequest = new NextRequest(request.url, {
    headers: pageRequestHeaders,
    method: request.method,
  });

  const intlResponse = stripLocaleSetCookie(handleI18nRouting(intlRequest));

  return finalizePageResponse(intlResponse, { startTime });
}

// ---------- API Middleware ---------- //

export const apiMiddleware = async (request: NextRequest) => {
  const { requestHeaders, response } = createForwardedContext(request);
  if (isDev) return finalizeApiResponse(request, response);
  // Skip rate limit if key is provided
  if (request.headers.get('x-tarnum-skip') === process.env.TARNUM_KEY) {
    return finalizeApiResponse(request, response);
  }

  if (request.method === 'OPTIONS') {
    return finalizeApiResponse(request, response);
  }

  const startTime = Date.now();

  //check if request pathname has a skip route
  const skips = API_SKIPS[request.method as keyof typeof API_SKIPS] || [];

  if (skips.some((skip) => skip.test(request.nextUrl.pathname))) {
    response.headers.set('x-itemdb-skip', 'true');
    Sentry.metrics.count('api.requests', 1, {
      attributes: {
        type: 'skip-route',
      },
    });
    Sentry.setTag('api_type', 'skip-route');
    return finalizeApiResponse(request, response, startTime);
  }

  const pathname = request.nextUrl.pathname;

  const clientIp = getClientIp(request);
  const ip = clientIp ? normalizeIP(clientIp) : undefined;

  const { score, isLikely: isBrowser } = isLikelyBrowser(request);
  requestHeaders.set('x-itemdb-score', score.toString());
  requestHeaders.set('x-itemdb-likely', isBrowser ? 'true' : 'false');
  Sentry.setTag('x-itemdb-score', score);

  // check ip ban — only for routes that feed the item quota (blocklist)
  if (ip && isItemQuotaRoute(request.method, pathname)) {
    try {
      await Redis.checkBan(ip);
    } catch (e) {
      if (e === Redis.API_ERROR_CODES.limitExceeded) {
        Sentry.metrics.count('api.requests', 1, {
          attributes: {
            type: 'rate-limited-request',
          },
        });

        const res = NextResponse.json({ error: 'Too many requests' }, { status: 429 });
        const ttl = await Redis.getBanTTL(ip);
        res.headers.set('Retry-After', ttl.toString());

        return finalizeApiResponse(request, res, startTime);
      }
    }
  }

  // request is coming from a cross-origin source (probably userscripts)
  const sessionCookie = request.cookies.get('idb-session-id');
  if (isBrowser) {
    if (sessionCookie && sessionCookie.value) {
      Sentry.setTag('api_type', 'session');
      try {
        const sessionId = await checkSession(sessionCookie.value);
        if (!!sessionId) {
          Sentry.metrics.count('api.requests', 1, {
            attributes: {
              type: 'session',
            },
          });

          return finalizeApiResponse(request, response, startTime);
        } else if (!sessionId) {
          Sentry.metrics.count('api.requests', 1, {
            attributes: {
              type: 'blocked-invalid-session',
            },
          });

          const res = NextResponse.json({ error: 'Invalid access' }, { status: 401 });
          res.cookies.set({ name: 'idb-session-id', value: '', maxAge: 0 });
          res.cookies.set({ name: 'idb-session-exp', value: '', maxAge: 0 });

          return res;
        }
      } catch (e) {
        console.error('Error validating session in middleware', e);
        if (e === Redis.API_ERROR_CODES.noRedis) {
          return finalizeApiResponse(request, response, startTime);
        }
      }
    }
  }

  // request is coming from a non-browser source -> check api token
  const apiToken = request.headers.get('x-itemdb-token');
  const tokenPayload = apiToken ? await verifyApiToken(apiToken) : null;
  if (apiToken && tokenPayload) {
    Sentry.setTag('api_type', 'api-token');
    Sentry.setTag('api_key_id', tokenPayload.sub);
    try {
      await Redis.checkApiToken(apiToken, {
        ip,
        path: request.nextUrl.pathname,
      });

      Sentry.metrics.count('api.requests', 1, {
        attributes: {
          type: 'api-token',
          api_key_id: String(tokenPayload.sub),
          route: apiKeyMetricRoute(pathname),
        },
      });

      return finalizeApiResponse(request, response, startTime);
    } catch (e) {
      if (e === Redis.API_ERROR_CODES.noRedis)
        return finalizeApiResponse(request, response, startTime);

      if (e === Redis.API_ERROR_CODES.limitExceeded) {
        Sentry.metrics.count('api.requests', 1, {
          attributes: {
            type: 'api-rate-limit',
            api_key_id: String(tokenPayload.sub),
            route: apiKeyMetricRoute(pathname),
          },
        });

        const res = NextResponse.json({ error: 'Too many requests' }, { status: 429 });
        const ttl = await Redis.getKeyTTL(apiToken);
        res.headers.set('Retry-After', ttl.toString());

        return finalizeApiResponse(request, res, startTime);
      }

      if (e === Redis.API_ERROR_CODES.invalidKey) {
        Sentry.metrics.count('api.requests', 1, {
          attributes: {
            type: 'api-invalid-key',
            api_key_id: String(tokenPayload.sub),
            route: apiKeyMetricRoute(pathname),
          },
        });

        return finalizeApiResponse(
          request,
          NextResponse.json({ error: 'Invalid API key' }, { status: 401 }),
          startTime
        );
      }
    }
  }

  // everything else will be blocked in a near future.
  response.headers.set('x-itemdb-block', 'true');

  // ------- track metrics ----------- //
  let type = 'blocked';
  if (sessionCookie) type += '-invalid-session';
  if (isBrowser) type += '-browser';
  else type += '-non-browser';

  Sentry.metrics.count('api.requests', 1, {
    attributes: {
      type: type,
    },
  });

  Sentry.setTag('api_type', 'undefined');

  return NextResponse.json({ error: 'Invalid access' }, { status: 401 });
};

/** `/api/v1/items/123` → `/api/v1/items` — low-cardinality route for Sentry metrics. */
function apiKeyMetricRoute(pathname: string) {
  return '/' + pathname.split('/').filter(Boolean).slice(0, 3).join('/');
}
