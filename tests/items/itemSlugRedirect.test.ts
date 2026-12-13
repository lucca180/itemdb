import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  cacheTag: vi.fn(),
  getCachedItem: vi.fn(),
  getCachedItemInternalId: vi.fn(),
  findSlugRedirectTarget: vi.fn(),
}));

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: mocks.cacheTag }));
vi.mock('@app/utils/cacheLifeNotFound', () => ({ cacheLifeNotFound: vi.fn() }));
vi.mock('@app/_components/Item/loadUtils', () => ({
  getCachedItem: mocks.getCachedItem,
  getCachedItemInternalId: mocks.getCachedItemInternalId,
}));
vi.mock('@utils/slugRedirect', () => ({ findSlugRedirectTarget: mocks.findSlugRedirectTarget }));
vi.mock('@app/_components/Item/Drops/loadItemDrops', () => ({ hasDisplayedDrops: vi.fn() }));
vi.mock('@app/_components/Item/itemPageGates', () => ({ needsDrops: vi.fn() }));
vi.mock('@app/_components/Item/seo/buildItemMetaDescription', () => ({
  buildItemMetaDescription: vi.fn(),
  truncateItemOgDescription: vi.fn(),
}));
vi.mock('@app/utils/appPage', () => ({
  buildItemDbHreflangAlternates: vi.fn(),
  getItemDbCanonical: vi.fn(),
  normalizeItemDbLocale: vi.fn(),
}));
vi.mock('@utils/SEO', () => ({ getDefaultSEO: vi.fn() }));

import { resolveItemRoute } from '@app/utils/loadItemPage';

const item = { internal_id: 7, slug: 'foo-bar' };

describe('item route with renamed slugs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCachedItemInternalId.mockResolvedValue(null);
    mocks.findSlugRedirectTarget.mockResolvedValue(null);
    mocks.getCachedItem.mockResolvedValue(null);
  });

  test('an old slug redirects to the current slug', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(7);
    mocks.getCachedItem.mockResolvedValue(item);

    expect(await resolveItemRoute('foo')).toEqual({
      type: 'redirect',
      href: '/item/foo-bar',
      item,
    });
    expect(mocks.findSlugRedirectTarget).toHaveBeenCalledWith('item', 'foo');
    expect(mocks.getCachedItem).toHaveBeenCalledWith(7);
    // an item that later takes 'foo' expires this entry
    expect(mocks.cacheTag).toHaveBeenCalledWith('slug-redirect-item-foo');
  });

  test('a live slug never looks at the redirect table', async () => {
    mocks.getCachedItemInternalId.mockResolvedValue(7);
    mocks.getCachedItem.mockResolvedValue(item);

    expect(await resolveItemRoute('foo-bar')).toEqual({ type: 'ok', item });
    expect(mocks.findSlugRedirectTarget).not.toHaveBeenCalled();
    expect(mocks.cacheTag).not.toHaveBeenCalled();
  });

  test('a redirect to a deleted item is a 404', async () => {
    mocks.findSlugRedirectTarget.mockResolvedValue(7);

    expect(await resolveItemRoute('foo')).toEqual({ type: 'notFound' });
  });

  test('an unknown slug is a 404', async () => {
    expect(await resolveItemRoute('nope')).toEqual({ type: 'notFound' });
    expect(mocks.getCachedItem).not.toHaveBeenCalled();
  });
});
