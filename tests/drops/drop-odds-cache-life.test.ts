import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadItemOpenableMeta } from '@app/_components/Item/Drops/loadItemDrops';

const { cacheLife, getItemDrops } = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  getItemDrops: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife, cacheTag: vi.fn() }));
vi.mock('@pages/api/v1/items/[id_name]/drops', () => ({ getItemDrops, SKIP_ITEMS: [] }));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems: vi.fn() }));

beforeEach(() => {
  cacheLife.mockClear();
  getItemDrops.mockReset();
});

describe('drop odds lifetime by openings', () => {
  it.each([
    [0, 'itemFast'],
    [99, 'itemFast'],
    [100, { stale: 300, revalidate: 600, expire: 3600 }],
    [249, { stale: 300, revalidate: 600, expire: 3600 }],
    [250, { stale: 300, revalidate: 3600, expire: 86400 }],
    [5000, { stale: 300, revalidate: 3600, expire: 86400 }],
  ])('%i openings → %o', async (openings, profile) => {
    getItemDrops.mockResolvedValue({ openings, drops: {} });
    // A distinct id per case: the loader is memoized per id
    await loadItemOpenableMeta(10_000 + openings, 'true');
    expect(cacheLife.mock.calls).toEqual([[profile]]);
  });

  it('keeps the fast lifetime when the item has no drop data', async () => {
    getItemDrops.mockResolvedValue(null);
    await loadItemOpenableMeta(20_000, 'true');
    expect(cacheLife.mock.calls).toEqual([['itemFast']]);
  });
});
