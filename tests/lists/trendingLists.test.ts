import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const metricsMock = vi.hoisted(() => vi.fn());
const prismaMock = vi.hoisted(() => ({ userList: { findMany: vi.fn() } }));

vi.mock('@umami/api-client', () => ({
  getClient: () => ({ getWebsiteMetrics: metricsMock }),
}));
vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems: vi.fn() }));
vi.mock('@services/ListService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  rawToList: (raw: object) => raw,
}));

beforeEach(() => {
  vi.stubEnv('UMAMI_API_CLIENT_ENDPOINT_2', 'https://umami.test');
  vi.stubEnv('NEXT_PUBLIC_UMAMI_ID_2', 'site');
  vi.stubEnv('FEATURED_LISTS', undefined);
  vi.stubEnv('FEATURED_UNTIL', undefined);
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test('getTrendingLists skips the excluded lists and fills their place', async () => {
  const slugs = ['advent-calendar', 'gift-drive', 'weekly-quest', 'snowager', 'dailies-map'];
  metricsMock.mockResolvedValue({
    data: slugs.map((slug, i) => ({ x: `/lists/official/${slug}`, y: 100 - i })),
  });
  prismaMock.userList.findMany.mockResolvedValue(
    slugs.map((slug, i) => ({ internal_id: i + 1, slug, officialTag: [], user: {} }))
  );
  const { getTrendingLists } = await import('@pages/api/v1/beta/trending');

  const lists = await getTrendingLists(3, [1, 2]);

  expect(lists.map((list) => list.slug)).toEqual(['weekly-quest', 'snowager', 'dailies-map']);
});
