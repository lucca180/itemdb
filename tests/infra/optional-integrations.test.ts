import { afterEach, describe, expect, test, vi } from 'vitest';

const getWebsiteMetricsMock = vi.hoisted(() => vi.fn());
const getClientMock = vi.hoisted(() => vi.fn(() => ({ getWebsiteMetrics: getWebsiteMetricsMock })));

vi.mock('@umami/api-client', () => ({ getClient: getClientMock }));
vi.mock('@utils/prisma', () => ({
  default: { userList: { findMany: vi.fn() } },
}));
vi.mock('@services/ItemService', () => ({
  ItemService: { getManyItems: vi.fn() },
}));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems: vi.fn() }));

describe('optional external integrations degrade gracefully when unconfigured', () => {
  const savedEnv = {
    WORDPRESS_URL: process.env.WORDPRESS_URL,
    UMAMI_API_CLIENT_ENDPOINT_2: process.env.UMAMI_API_CLIENT_ENDPOINT_2,
    NEXT_PUBLIC_UMAMI_ID_2: process.env.NEXT_PUBLIC_UMAMI_ID_2,
    FEATURED_LISTS: process.env.FEATURED_LISTS,
    FEATURED_UNTIL: process.env.FEATURED_UNTIL,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.resetModules();
    vi.clearAllMocks();
  });

  test('WordPress helpers return empty results when WORDPRESS_URL is unset', async () => {
    delete process.env.WORDPRESS_URL;
    vi.resetModules();

    const { wp_getLatestPosts } = await import('@pages/api/wp/posts');
    const { wp_getBySlug } = await import('@pages/api/wp/posts/[slug]');

    await expect(wp_getLatestPosts()).resolves.toEqual([]);
    await expect(wp_getBySlug('some-article')).resolves.toBeNull();
  });

  test('Umami trending helpers return empty results without calling API when unconfigured', async () => {
    delete process.env.UMAMI_API_CLIENT_ENDPOINT_2;
    delete process.env.NEXT_PUBLIC_UMAMI_ID_2;
    delete process.env.FEATURED_LISTS;
    delete process.env.FEATURED_UNTIL;
    vi.resetModules();

    const trendingApi = await import('@pages/api/v1/beta/trending');
    const trendingSvc = await import('@services/item/trendingItems');

    await expect(trendingApi.getTrendingItems(8)).resolves.toEqual([]);
    await expect(trendingApi.getTrendingLists(9)).resolves.toEqual([]);
    await expect(trendingApi.getTrendingShops(5)).resolves.toEqual([]);
    await expect(trendingSvc.getUmamiPathPageviews('lists/official/')).resolves.toEqual(new Map());
    await expect(trendingSvc.getTrendingItemsV2(8)).resolves.toEqual([]);

    expect(getClientMock).not.toHaveBeenCalled();
    expect(getWebsiteMetricsMock).not.toHaveBeenCalled();
  });
});
