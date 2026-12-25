import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const checkAuthMock = vi.hoisted(() => vi.fn());
const prismaMock = vi.hoisted(() => ({ user: { update: vi.fn() } }));

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));
vi.mock('@utils/auth/userCache', () => ({ invalidateCachedUser: vi.fn() }));
vi.mock('@utils/triggerAppRevalidation', () => ({ triggerAppRevalidation: vi.fn() }));

import alterUser from '@pages/api/auth/alterUser';
import usersHandler from '@pages/api/v1/users/[username]/index';
import { isReservedUsername, isValidUsername } from '@utils/auth/username';

const call = async (
  handler: (req: NextApiRequest, res: NextApiResponse) => unknown,
  body: Record<string, unknown>
) => {
  const res = { statusCode: 200, body: null as any };
  const api = {
    status: (code: number) => ((res.statusCode = code), api),
    json: (data: unknown) => ((res.body = data), api),
    setHeader: () => api,
  };
  await handler(
    { method: 'POST', headers: {}, cookies: {}, query: {}, body } as unknown as NextApiRequest,
    api as unknown as NextApiResponse
  );
  return res;
};

const signIn = (username: string | null) =>
  checkAuthMock.mockResolvedValue({ user: { id: 'user-1', username, banned: false } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  prismaMock.user.update.mockImplementation(async ({ data }) => ({
    id: 'user-1',
    role: 'USER',
    email: 'user@example.com',
    last_login: new Date(),
    createdAt: new Date(),
    xp: 0,
    flags: null,
    ...data,
  }));
});

test.each([
  'official',
  'Official',
  'itemdb',
  'item_db',
  'itemdb_support',
  'the_itemdb',
  'ADMIN',
  'Neopets_Team',
  'import',
])('%s is reserved', (name) => expect(isReservedUsername(name)).toBe(true));

test.each(['lucca', 'unofficial_fan', 'modest_mouse', 'neopets_fan'])('%s is available', (name) =>
  expect(isReservedUsername(name)).toBe(false)
);

test.each([undefined, null, 1, '', 'a b', 'a/b', 'é', ['abc']])('%s is not valid', (name) =>
  expect(isValidUsername(name)).toBe(false)
);

describe.each([
  ['POST /api/auth/alterUser', alterUser],
  ['POST /api/v1/users/[username]', usersHandler],
])('%s', (_name, handler) => {
  test('sets the username of a new account', async () => {
    signIn(null);
    const res = await call(handler, { username: 'new_user', neopetsUser: 'neo' });

    expect(res.statusCode).toBe(200);
    expect(prismaMock.user.update.mock.calls[0][0].data).toMatchObject({
      username: 'new_user',
      neo_user: 'neo',
    });
  });

  test('never renames an account', async () => {
    signIn('original');
    await call(handler, { username: 'renamed', neopetsUser: 'neo' });

    expect(prismaMock.user.update.mock.calls[0][0].data.username).toBe('original');
  });

  test('an account that already has a reserved username can still save', async () => {
    signIn('itemdb');
    const res = await call(handler, { username: 'itemdb', neopetsUser: 'neo' });

    expect(res.statusCode).toBe(200);
  });

  test.each([
    { username: 'official', neopetsUser: 'neo' },
    { username: 'a b', neopetsUser: 'neo' },
    { username: 'ok', neopetsUser: '<b>' },
    { neopetsUser: 'neo' },
  ])('rejects %j', async (body) => {
    signIn(null);
    const res = await call(handler, body);

    expect(res.statusCode).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  test('ignores an unknown locale', async () => {
    signIn('user');
    await call(handler, { username: 'user', neopetsUser: 'neo', prefLang: 'pt; Domain=x' });

    expect(prismaMock.user.update.mock.calls[0][0].data.pref_lang).toBeUndefined();
  });

  test('does not expose database errors', async () => {
    signIn(null);
    prismaMock.user.update.mockRejectedValue(new Error('Unique constraint failed'));
    const res = await call(handler, { username: 'taken', neopetsUser: 'neo' });

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Something went wrong' });
  });
});
