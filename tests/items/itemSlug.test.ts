import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  items: {
    findMany: vi.fn(),
  },
}));

vi.mock('@utils/prisma', () => ({ default: prismaMock }));

import { createItemSlug, pickFreeSlug } from '@utils/item/itemSlug';

const taken = (...slugs: (string | null)[]) =>
  prismaMock.items.findMany.mockResolvedValue(slugs.map((slug) => ({ slug })));

describe('pickFreeSlug', () => {
  test('returns the base when it is free', () => {
    expect(pickFreeSlug('foo', new Set(['foo-2']))).toBe('foo');
  });

  test('returns the lowest free suffix', () => {
    expect(pickFreeSlug('foo', new Set(['foo', 'foo-2', 'foo-4']))).toBe('foo-3');
  });
});

describe('createItemSlug', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    taken();
  });

  test('uses the plain slug when nothing matches', async () => {
    expect(await createItemSlug('Baking Display of Happiness')).toBe('baking-display-of-happiness');
  });

  test('regression ITEMDB-8DK: the exact slug is taken by another item', async () => {
    taken('mme23-s5a-baking-display-of-happiness');
    expect(await createItemSlug('MME23-S5a: Baking Display of Happiness', { excludeId: 1 })).toBe(
      'mme23-s5a-baking-display-of-happiness-2'
    );
  });

  test('uses the free base even when only numbered slugs exist', async () => {
    taken('robot-rock-2');
    expect(await createItemSlug('Robot Rock')).toBe('robot-rock');
  });

  test('fills a gap instead of counting the family', async () => {
    taken('foo', 'foo-3');
    expect(await createItemSlug('Foo')).toBe('foo-2');
  });

  test('skips slugs taken by names that end in a number', async () => {
    taken('series', 'series-2', 'series-3');
    expect(await createItemSlug('Series')).toBe('series-4');
  });

  test('counts reserved slugs from the same batch', async () => {
    taken('foo');
    expect(await createItemSlug('Foo', { reserved: new Set(['foo-2']) })).toBe('foo-3');
  });

  test('ignores rows without a slug', async () => {
    taken(null);
    expect(await createItemSlug('Foo')).toBe('foo');
  });

  test('excludes the renamed item from the lookup', async () => {
    await createItemSlug('Foo', { excludeId: 42 });
    expect(prismaMock.items.findMany).toHaveBeenCalledWith({
      where: { slug: { startsWith: 'foo' }, NOT: { internal_id: 42 } },
      select: { slug: true },
    });
  });

  test('does not filter by id for new items', async () => {
    await createItemSlug('Foo');
    expect(prismaMock.items.findMany).toHaveBeenCalledWith({
      where: { slug: { startsWith: 'foo' } },
      select: { slug: true },
    });
  });
});
