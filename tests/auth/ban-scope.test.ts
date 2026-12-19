import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { Readable } from 'node:stream';

const checkAuthMock = vi.hoisted(() => vi.fn());
const prismaMock = vi.hoisted(() => ({ restockSession: { createMany: vi.fn() } }));

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));

import { rawToUser } from '@pages/api/auth/login';
import getSessionHandler from '@pages/api/v1/users/getSession';
import restockHandler from '@pages/api/v1/restock/index';
import { verifySessionToken } from '@utils/api/api-utils';

const HOUR = 60 * 60;

const makeUser = (overrides: { xp?: number; flags?: string | null } = {}) =>
  rawToUser({
    id: 'user-1',
    role: 'USER',
    email: 'user@example.com',
    last_login: new Date(),
    createdAt: new Date(),
    xp: 0,
    flags: null,
    ...overrides,
  } as Parameters<typeof rawToUser>[0]);

const lowXp = () => makeUser({ xp: -1051 });
const tempMail = () => makeUser({ flags: 'temp_mail' });

const makeRes = () => {
  const res = { statusCode: 200, body: null as unknown, cookies: [] as string[] };
  const api = {
    status: (code: number) => ((res.statusCode = code), api),
    json: (body: unknown) => ((res.body = body), api),
    setHeader: (_name: string, value: string[]) => ((res.cookies = value), api),
  };
  return { res, api: api as unknown as NextApiResponse };
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/v1/users/getSession', () => {
  const getSession = async (user: ReturnType<typeof makeUser> | null) => {
    checkAuthMock.mockResolvedValue({ user, decodedToken: null });
    const { res, api } = makeRes();
    await getSessionHandler(
      { method: 'POST', cookies: {}, headers: {}, body: {} } as unknown as NextApiRequest,
      api
    );

    const cookie = res.cookies.find((c) => c.startsWith('idb-session-id='))!;
    const payload = await verifySessionToken(cookie.split(';')[0].replace('idb-session-id=', ''));
    const maxAge = Number(cookie.match(/Max-Age=(\d+)/)![1]);
    return { status: res.statusCode, maxAge, limit: (payload as { limit: number }).limit };
  };

  test.each([
    ['logged out', () => null, 36 * HOUR, 5000],
    ['low xp', lowXp, 36 * HOUR, 5000],
    ['disposable email', tempMail, 36 * HOUR, 5000],
    ['logged in', () => makeUser(), 14 * 24 * HOUR, 10000],
  ])('%s', async (_name, user, maxAge, limit) => {
    expect(await getSession(user())).toEqual({ status: 200, maxAge, limit });
  });
});

describe('POST /api/v1/restock', () => {
  const importSession = async (user: ReturnType<typeof makeUser> | null) => {
    checkAuthMock.mockResolvedValue({ user, decodedToken: null });
    const now = Date.now();
    const body = JSON.stringify({
      sessionList: [{ shopId: 1, version: 2, startDate: now - 1000, lastRefresh: now }],
    });
    const req = Object.assign(Readable.from([Buffer.from(body)]), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    });
    const { res, api } = makeRes();
    await restockHandler(req as unknown as NextApiRequest, api);
    return res.statusCode;
  };

  test('a banned user can import their own sessions', async () => {
    const user = lowXp();
    expect(user.banned).toBe(true);
    expect(await importSession(user)).toBe(200);
    expect(prismaMock.restockSession.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ user_id: 'user-1', shop_id: 1 })],
    });
  });

  test('a logged out user cannot', async () => {
    expect(await importSession(null)).toBe(401);
    expect(prismaMock.restockSession.createMany).not.toHaveBeenCalled();
  });
});
