import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(),
  findList: vi.fn(),
  findLists: vi.fn(),
}));

vi.mock('@utils/prisma', () => ({
  default: {
    user: { findUnique: mocks.findUser },
    userList: { findUnique: mocks.findList, findMany: mocks.findLists },
  },
}));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: vi.fn(async () => ({ user: null })) }));

import handler from '@pages/api/v1/lists/match/[...usernames]';

const get = async (usernames: string[], query: Record<string, string> = {}) => {
  const res = { status: vi.fn(), json: vi.fn(), setHeader: vi.fn() };
  res.status.mockReturnValue(res);

  await handler({ method: 'GET', query: { usernames, ...query } } as any, res as any);

  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
};

describe('GET /api/v1/lists/match/[seeker]/[offerer]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.findUser.mockImplementation(async ({ where }) => ({ id: `id-${where.username}` }));
    mocks.findList.mockResolvedValue(null);
    mocks.findLists.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('returns the matches of two existing users', async () => {
    expect(await get(['seeker', 'offerer'])).toEqual({ status: 200, body: {} });
  });

  test('an unknown user is a 404 and is not logged as an error', async () => {
    mocks.findUser.mockResolvedValue(null);

    expect(await get(['ghost', 'offerer'])).toEqual({
      status: 404,
      body: { error: 'User Not Found' },
    });
    expect(console.error).not.toHaveBeenCalled();
  });

  test('an unknown list is a 404 and is not logged as an error', async () => {
    expect(await get(['seeker', 'offerer'], { list_id: '1' })).toEqual({
      status: 404,
      body: { error: 'List Not Found' },
    });
    expect(console.error).not.toHaveBeenCalled();
  });

  test.each([[['seeker']], [['seeker', 'offerer', 'junk.json']]])(
    'rejects %j without touching the database',
    async (usernames) => {
      expect((await get(usernames)).status).toBe(400);
      expect(mocks.findUser).not.toHaveBeenCalled();
    }
  );

  test('unexpected errors are still logged and answer 500', async () => {
    mocks.findUser.mockRejectedValue(new Error('db down'));

    expect((await get(['seeker', 'offerer'])).status).toBe(500);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
