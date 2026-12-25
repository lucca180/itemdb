import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { NextRequest } from 'next/server';
import type { User, UserList } from '@types';

const viewer = vi.hoisted(() => ({ user: null as unknown }));

vi.mock('@utils/prisma', () => ({ default: {} }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: async () => ({ user: viewer.user }) }));
vi.mock('@utils/auth/getServerCurrentUser', () => ({
  getServerCurrentUser: async () => ({ user: viewer.user }),
}));

import { ListService } from '@services/ListService';
import itemsHandler from '@pages/api/v1/lists/[username]/[list_id]/items';
import itemdataHandler from '@pages/api/v1/lists/[username]/[list_id]/itemdata';
import { GET as itemdataV2 } from '@app/api/v2/lists/[username]/[list_id]/itemdata/route';

const NO_STORE = 'private, no-store';
const owner = { id: 'owner', isAdmin: false } as User;
const other = { id: 'other', isAdmin: false } as User;
const admin = { id: 'admin', isAdmin: true } as User;

const setup = (visibility: UserList['visibility'], user: User | null) => {
  viewer.user = user;
  const list = { internal_id: 1, visibility, owner: { id: 'owner' } } as UserList;
  vi.spyOn(ListService.prototype, 'getList').mockResolvedValue(list);
  vi.spyOn(ListService.prototype, 'getListItemInfo').mockResolvedValue([]);
  vi.spyOn(ListService.prototype, 'getListItems').mockResolvedValue([]);
  vi.spyOn(ListService.prototype, 'getListItemsV2').mockResolvedValue({
    data: [],
    dbCount: 0,
    hasNextPage: false,
    list,
  });
};

const v1 =
  (handler: (req: NextApiRequest, res: NextApiResponse) => unknown, path: string) => async () => {
    const headers: Record<string, string> = {};
    const api = {
      status: () => api,
      json: () => api,
      getHeader: (name: string) => headers[name],
      setHeader: (name: string, value: string) => ((headers[name] = value), api),
    };
    await handler(
      {
        method: 'GET',
        url: `/api/v1/lists/user/1/${path}`,
        headers: {},
        cookies: {},
        query: { username: 'user', list_id: '1' },
      } as unknown as NextApiRequest,
      api as unknown as NextApiResponse
    );
    return headers['Cache-Control'];
  };

const v2 = async () => {
  const res = await itemdataV2(new NextRequest('http://localhost/api/v2/lists/user/1/itemdata'), {
    params: Promise.resolve({ username: 'user', list_id: '1' }),
  });
  return res.headers.get('Cache-Control');
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  ['v1 items', v1(itemsHandler, 'items')],
  ['v1 itemdata', v1(itemdataHandler, 'itemdata')],
  ['v2 itemdata', v2],
])('%s', (_name, getCacheControl) => {
  test.each([
    ['private list, owner', 'private', owner],
    ['public list, owner', 'public', owner],
    ['public list, admin', 'public', admin],
  ] as const)('%s is never cached by the CDN', async (_case, visibility, user) => {
    setup(visibility, user);
    expect(await getCacheControl()).toBe(NO_STORE);
  });

  test.each([
    ['public list, logged out', 'public', null],
    ['public list, another user', 'public', other],
    ['unlisted list, logged out', 'unlisted', null],
  ] as const)('%s is cached by the CDN', async (_case, visibility, user) => {
    setup(visibility, user);
    expect(await getCacheControl()).toContain('s-maxage=180');
  });
});
