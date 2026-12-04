import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemRevalidateTags, isAppCacheTag } from '@utils/appCacheTags';
import { revalidateAppCacheTags, revalidateItemPriceCaches } from '@utils/revalidateAppCacheTags';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';
import { POST } from '@app/api/internal/revalidate/route';

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock('next/cache', () => ({ revalidateTag, cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@utils/auth/getServerCurrentUser', () => ({
  getServerCurrentUser: vi.fn(async () => ({ user: null })),
}));

const calls = () => revalidateTag.mock.calls.map(([tag, profile]) => [tag, profile]);

beforeEach(() => revalidateTag.mockClear());

describe('item price tags', () => {
  it('targets the item record and the price history', () => {
    expect(ItemRevalidateTags.prices(7)).toEqual(['item-7-data', 'item-7-np-prices']);
    expect(isAppCacheTag('item-7-data')).toBe(true);
  });
});

describe('revalidateAppCacheTags', () => {
  it('is stale-while-revalidate by default, except list tags', () => {
    revalidateAppCacheTags(['item-7-data', 'user-lists-someone']);
    expect(calls()).toEqual([
      ['item-7-data', 'max'],
      ['user-lists-someone', { expire: 0 }],
    ]);
  });

  it('expires every tag immediately when asked', () => {
    revalidateAppCacheTags(['item-7-data', 'home-latest-prices'], { immediate: true });
    expect(calls()).toEqual([
      ['item-7-data', { expire: 0 }],
      ['home-latest-prices', { expire: 0 }],
    ]);
  });

  it('expires a new price now and refreshes the rest in the background', () => {
    revalidateItemPriceCaches(7);
    expect(calls()).toEqual([
      ['item-7-data', { expire: 0 }],
      ['item-7-np-prices', { expire: 0 }],
      ['item-7', 'max'],
      ['home-latest-prices', 'max'],
    ]);
  });
});

describe('immediate revalidation through the internal route', () => {
  const previousSecret = process.env.REVALIDATE_SECRET;

  beforeEach(() => {
    process.env.REVALIDATE_SECRET = 'test-secret';
  });
  afterEach(() => {
    if (previousSecret === undefined) delete process.env.REVALIDATE_SECRET;
    else process.env.REVALIDATE_SECRET = previousSecret;
    vi.unstubAllGlobals();
  });

  const post = (body: unknown) =>
    POST(
      new Request('http://localhost/api/internal/revalidate', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );

  it('sends the flag from triggerAppRevalidation', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);

    await triggerAppRevalidation({ tags: ['item-7-data'], immediate: true });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      tags: ['item-7-data'],
      immediate: true,
    });
  });

  it('expires the tags when the flag is true', async () => {
    const response = await post({ tags: ['item-7-data', 'item-7-np-prices'], immediate: true });

    expect(response.status).toBe(200);
    expect(calls()).toEqual([
      ['item-7-data', { expire: 0 }],
      ['item-7-np-prices', { expire: 0 }],
    ]);
  });

  it('keeps stale-while-revalidate without the flag', async () => {
    await post({ tags: ['item-7-data'], immediate: 'yes' });
    expect(calls()).toEqual([['item-7-data', 'max']]);
  });
});
