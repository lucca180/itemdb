import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  slugRedirect: {
    deleteMany: vi.fn(),
    upsert: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  items: {
    findMany: vi.fn(),
  },
}));
const triggerAppRevalidation = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/triggerAppRevalidation', () => ({ triggerAppRevalidation }));

import {
  claimItemSlugs,
  findSlugRedirectTarget,
  recordSlugChange,
  revalidateItemSlugRedirects,
} from '@utils/slugRedirect';

const db = prismaMock as unknown as Parameters<typeof recordSlugChange>[0];

describe('recordSlugChange', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.slugRedirect.deleteMany.mockResolvedValue({ count: 0 });
  });

  test('points the old slug at the target and frees the new one', async () => {
    const claimed = await recordSlugChange(db, {
      kind: 'item',
      targetId: 7,
      oldSlug: 'foo',
      newSlug: 'foo-bar',
    });

    expect(claimed).toBe(false);
    expect(prismaMock.slugRedirect.deleteMany).toHaveBeenCalledWith({
      where: { kind: 'item', oldSlug: 'foo-bar' },
    });
    expect(prismaMock.slugRedirect.upsert).toHaveBeenCalledWith({
      where: { kind_oldSlug: { kind: 'item', oldSlug: 'foo' } },
      create: { kind: 'item', oldSlug: 'foo', targetId: 7 },
      update: { targetId: 7 },
    });
  });

  test('does nothing when the slug did not change', async () => {
    await recordSlugChange(db, { kind: 'item', targetId: 7, oldSlug: 'foo', newSlug: 'foo' });
    await recordSlugChange(db, {
      kind: 'official_list',
      targetId: 3,
      oldSlug: null,
      newSlug: null,
    });

    expect(prismaMock.slugRedirect.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.slugRedirect.upsert).not.toHaveBeenCalled();
  });

  test('reports when the new slug was a redirect', async () => {
    prismaMock.slugRedirect.deleteMany.mockResolvedValue({ count: 1 });

    expect(
      await recordSlugChange(db, { kind: 'item', targetId: 9, oldSlug: 'baz', newSlug: 'foo' })
    ).toBe(true);
  });

  test('a list that becomes official only claims its slug', async () => {
    await recordSlugChange(db, {
      kind: 'official_list',
      targetId: 3,
      oldSlug: null,
      newSlug: 'stamps',
    });

    expect(prismaMock.slugRedirect.deleteMany).toHaveBeenCalledWith({
      where: { kind: 'official_list', oldSlug: 'stamps' },
    });
    expect(prismaMock.slugRedirect.upsert).not.toHaveBeenCalled();
  });

  test('a list that stops being official keeps its old official slug redirecting', async () => {
    await recordSlugChange(db, {
      kind: 'official_list',
      targetId: 3,
      oldSlug: 'stamps',
      newSlug: null,
    });

    expect(prismaMock.slugRedirect.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.slugRedirect.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { kind: 'official_list', oldSlug: 'stamps', targetId: 3 } })
    );
  });

  test('an item without a slug yet records nothing to redirect', async () => {
    await recordSlugChange(db, { kind: 'item', targetId: 7, oldSlug: null, newSlug: 'foo' });

    expect(prismaMock.slugRedirect.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.slugRedirect.upsert).not.toHaveBeenCalled();
  });
});

describe('claimItemSlugs', () => {
  beforeEach(() => vi.clearAllMocks());

  test('drops and expires the redirects of slugs new items took', async () => {
    prismaMock.slugRedirect.findMany.mockResolvedValue([{ oldSlug: 'foo' }, { oldSlug: 'bar' }]);
    // 'bar' was skipped by createMany, so its redirect stays
    prismaMock.items.findMany.mockResolvedValue([{ slug: 'foo' }]);

    await claimItemSlugs(['foo', 'bar', 'baz']);

    expect(prismaMock.slugRedirect.findMany).toHaveBeenCalledWith({
      where: { kind: 'item', oldSlug: { in: ['foo', 'bar', 'baz'] } },
      select: { oldSlug: true },
    });
    expect(prismaMock.items.findMany).toHaveBeenCalledWith({
      where: { slug: { in: ['foo', 'bar'] } },
      select: { slug: true },
    });
    expect(prismaMock.slugRedirect.deleteMany).toHaveBeenCalledWith({
      where: { kind: 'item', oldSlug: { in: ['foo'] } },
    });
    expect(triggerAppRevalidation).toHaveBeenCalledWith({
      tags: ['slug-redirect-item-foo'],
      immediate: true,
    });
  });

  test('does nothing when no new slug was a redirect', async () => {
    prismaMock.slugRedirect.findMany.mockResolvedValue([]);

    await claimItemSlugs(['foo']);

    expect(prismaMock.items.findMany).not.toHaveBeenCalled();
    expect(prismaMock.slugRedirect.deleteMany).not.toHaveBeenCalled();
    expect(triggerAppRevalidation).not.toHaveBeenCalled();
  });

  test('skips the queries for an empty batch', async () => {
    await claimItemSlugs([]);
    await revalidateItemSlugRedirects([]);

    expect(prismaMock.slugRedirect.findMany).not.toHaveBeenCalled();
    expect(triggerAppRevalidation).not.toHaveBeenCalled();
  });
});

describe('findSlugRedirectTarget', () => {
  beforeEach(() => vi.clearAllMocks());

  test('returns the target id of an old slug', async () => {
    prismaMock.slugRedirect.findUnique.mockResolvedValue({ targetId: 42 });

    expect(await findSlugRedirectTarget('item', 'foo')).toBe(42);
    expect(prismaMock.slugRedirect.findUnique).toHaveBeenCalledWith({
      where: { kind_oldSlug: { kind: 'item', oldSlug: 'foo' } },
      select: { targetId: true },
    });
  });

  test('returns null for an unknown slug', async () => {
    prismaMock.slugRedirect.findUnique.mockResolvedValue(null);

    expect(await findSlugRedirectTarget('official_list', 'nope')).toBeNull();
  });
});
