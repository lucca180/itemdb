import type { NextApiRequest, NextApiResponse } from 'next';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const { doSearch } = vi.hoisted(() => ({ doSearch: vi.fn() }));

vi.mock('@pages/api/v1/search', () => ({ doSearch }));
vi.mock('@utils/prisma', () => ({ default: { $queryRaw: vi.fn(async () => []) } }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: vi.fn(async () => ({ user: null })) }));

import handler from '@pages/api/v1/search/omni';

const searchShops = async (query: string, categories: string[]) => {
  doSearch.mockResolvedValue({ content: categories.map((category) => ({ category })) });

  const json = vi.fn();
  const res = { status: () => ({ json }) } as unknown as NextApiResponse;
  const url = `/api/v1/search/omni?s=${query}&limit=5`;
  await handler({ method: 'GET', url, headers: {}, cookies: {} } as unknown as NextApiRequest, res);

  return json.mock.calls[0][0].restockShop.map((shop: { id: string }) => shop.id);
};

describe('omni search restock shops', () => {
  beforeEach(() => doSearch.mockReset());

  test('does not repeat a shop found by both its name and the category of the items', async () => {
    expect(await searchShops('usuki', ['usuki doll', 'Special', 'usuki doll'])).toEqual(['48']);
  });

  test('completes the list with the shops of the most common categories', async () => {
    expect(await searchShops('zzzz', ['Food', 'usuki doll', 'usuki doll'])).toEqual(['48', '1']);
  });
});
