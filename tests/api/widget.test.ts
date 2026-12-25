import { beforeEach, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const mocks = vi.hoisted(() => ({
  latestItems: vi.fn(),
  latestPrices: vi.fn(),
  trending: vi.fn(),
  ncMall: vi.fn(),
  listItems: vi.fn(),
}));

vi.mock('@pages/api/v1/items', () => ({ getLatestItems: mocks.latestItems }));
vi.mock('@pages/api/v1/prices', () => ({ getLatestPricedItems: mocks.latestPrices }));
vi.mock('@pages/api/v1/beta/trending', () => ({ getTrendingItems: mocks.trending }));
vi.mock('@pages/api/v1/mall', () => ({ getNCMallItemsData: mocks.ncMall }));
vi.mock('@services/ListService', () => ({
  ListService: { initUser: () => ({ getListItems: mocks.listItems }) },
}));
vi.mock('@components/Widget/Widget', () => ({ Widget: () => null }));

import handler from '@pages/api/widget/index';

const get = async (query: Record<string, string>) => {
  const res = { statusCode: 200 };
  const api = {
    status: (code: number) => ((res.statusCode = code), api),
    send: () => api,
    setHeader: () => api,
  };
  await handler(
    { method: 'GET', query } as unknown as NextApiRequest,
    api as unknown as NextApiResponse
  );
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(mocks).forEach((mock) => mock.mockResolvedValue([]));
});

test.each([
  [undefined, 5],
  ['6', 6],
  ['100', 100],
  ['10000000', 100],
  ['Infinity', 100],
  ['-3', 1],
  ['2.7', 2],
  ['abc', 5],
])('limit=%s asks for %i items', async (limit, expected) => {
  await get(limit === undefined ? {} : { limit });
  expect(mocks.latestItems).toHaveBeenCalledWith(expected, true);
});

test.each([
  ['latest-prices', mocks.latestPrices],
  ['trending-items', mocks.trending],
  ['latest-ncmall', mocks.ncMall],
  ['leaving-ncmall', mocks.ncMall],
])('%s is capped', async (type, loader) => {
  await get({ type, limit: '99999' });
  expect(loader.mock.calls[0][0]).toBe(100);
});

test('list is capped', async () => {
  await get({ type: 'list', list_id: '1', list_owner: 'user', limit: '99999' });
  expect(mocks.listItems).toHaveBeenCalledWith({ listId: '1', username: 'user', limit: 100 });
});
