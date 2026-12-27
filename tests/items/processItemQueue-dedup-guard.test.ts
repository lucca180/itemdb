import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  itemProcess: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  items: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
}));

const detectWearableMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({
  default: prismaMock,
}));

vi.mock('@utils/item/detectWearable', () => ({
  detectWearable: detectWearableMock,
}));

import type { ItemProcess } from '@prisma/generated/client';
import { updateOrAddDB, type ProcessContext } from '@utils/item/processItemQueue';

const itemProcess = (overrides: Partial<ItemProcess> = {}): ItemProcess =>
  ({
    internal_id: 1,
    item_id: null,
    name: 'Item',
    description: null,
    image: 'https://images.neopets.com/items/item.gif',
    image_id: 'item_image',
    category: null,
    rarity: null,
    weight: null,
    isNC: false,
    isBD: false,
    type: 'np',
    est_val: null,
    specialType: null,
    status: null,
    releaseDate: null,
    retiredDate: null,
    isWearable: false,
    addedAt: new Date(),
    updatedAt: new Date(),
    ip_address: null,
    language: 'en',
    hash: null,
    manual_check: null,
    processed: false,
    meta: null,
    ...overrides,
  }) as ItemProcess;

const newCtx = (): ProcessContext => ({ usedSlugs: new Set(), manualChecks: [] });

// Distinguish the two `items.findMany` calls (dbItemList vs dbSlugItems) by their where shape.
function mockFindMany(dbItemList: unknown[], dbSlugItems: unknown[] = []) {
  prismaMock.items.findMany.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => {
      if ('slug' in where) return dbSlugItems;
      return dbItemList;
    }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.itemProcess.findFirst.mockResolvedValue(null); // no pre-existing manual_check
  detectWearableMock.mockResolvedValue(false);
  mockFindMany([]);
});

describe('updateOrAddDB dedup guard', () => {
  test('rename pattern (image matches, name differs, item_id absent) → name conflict, no create', async () => {
    prismaMock.items.findFirst.mockResolvedValueOnce({ internal_id: 999 }); // renameGuard hit

    const result = await updateOrAddDB(
      itemProcess({ name: 'Fluttering Faerie Skeith', image_id: 'nostalgic_faerie_skeith' }),
      newCtx()
    );

    expect(result).toBeUndefined();
    expect(prismaMock.items.findFirst).toHaveBeenCalledTimes(1);
    expect(prismaMock.itemProcess.update).toHaveBeenCalledWith({
      data: { manual_check: "'name' Merge Conflict with (999)" },
      where: { internal_id: 1 },
    });
  });

  test('re-art pattern (name matches, image differs, item_id absent) → image conflict, no create', async () => {
    prismaMock.items.findFirst
      .mockResolvedValueOnce(null) // renameGuard miss
      .mockResolvedValueOnce({ internal_id: 888 }); // reArtGuard hit

    const result = await updateOrAddDB(
      itemProcess({ name: 'Existing Name', image_id: 'new_redesigned_art' }),
      newCtx()
    );

    expect(result).toBeUndefined();
    expect(prismaMock.items.findFirst).toHaveBeenCalledTimes(2);
    expect(prismaMock.itemProcess.update).toHaveBeenCalledWith({
      data: { manual_check: "'image' Merge Conflict with (888)" },
      where: { internal_id: 1 },
    });
  });

  test('regression: name+image match an existing row but item_id differs → still creates, no guard query', async () => {
    mockFindMany([{ internal_id: 42, item_id: 111, name: 'Same Name', image_id: 'same_img' }]);

    const result = await updateOrAddDB(
      itemProcess({ item_id: 555, name: 'Same Name', image_id: 'same_img' }),
      newCtx()
    );

    expect(result).toBeDefined();
    expect(result?.item_id).toBe(555);
    expect(prismaMock.items.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });

  test('regression: genuinely new item (no signal matches anything) → still creates', async () => {
    prismaMock.items.findFirst.mockResolvedValue(null); // both guards miss

    const result = await updateOrAddDB(
      itemProcess({ name: 'Totally New Item', image_id: 'brand_new_image' }),
      newCtx()
    );

    expect(result).toBeDefined();
    expect(result?.name).toBe('Totally New Item');
    expect(prismaMock.items.findFirst).toHaveBeenCalledTimes(2);
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });

  test('rename guard matches rows without item_id; re-art guard only "established" rows', async () => {
    prismaMock.items.findFirst.mockResolvedValue(null);

    await updateOrAddDB(itemProcess({ name: 'X', image_id: 'y' }), newCtx());

    const [renameCall, reArtCall] = prismaMock.items.findFirst.mock.calls;
    expect(renameCall[0].where).toEqual({ image_id: 'y', name: { not: 'X' } });
    expect(reArtCall[0].where.item_id).toEqual({ not: null });
  });

  test('rename guard with an item_id only matches rows without item_id (same art, different item_id = different item)', async () => {
    prismaMock.items.findFirst.mockResolvedValue(null);

    const result = await updateOrAddDB(
      itemProcess({ item_id: 101426, name: 'Capsule Variant', image_id: 'shared_art' }),
      newCtx()
    );

    expect(result).toBeDefined();
    expect(result?.item_id).toBe(101426);
    // re-art guard is skipped: any hit would have a different item_id
    expect(prismaMock.items.findFirst).toHaveBeenCalledTimes(1);
    const [renameCall] = prismaMock.items.findFirst.mock.calls;
    expect(renameCall[0].where).toEqual({
      image_id: 'shared_art',
      name: { not: 'Capsule Variant' },
      item_id: null,
    });
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });
});

describe('updateOrAddDB pending manual check', () => {
  const DUPLICATE_NAME = 'More than one entry exists with the same name.';
  const variants = [
    { internal_id: 1, item_id: 89771, name: 'Capsule', image_id: 'capsule' },
    { internal_id: 2, item_id: 89787, name: 'Capsule', image_id: 'capsule' },
  ];

  // Applies the `manual_check` filter of the pending-row lookup.
  function mockPending(...pending: string[]) {
    prismaMock.itemProcess.findFirst.mockImplementation(
      async ({ where }: { where: { manual_check: { notIn?: string[] } } }) => {
        const match = pending.find((x) => !where.manual_check.notIn?.includes(x));
        return match ? { manual_check: match } : null;
      }
    );
  }

  test('a pending duplicate-name row does not block a report with a new item_id', async () => {
    mockPending(DUPLICATE_NAME);
    mockFindMany(variants);

    const result = await updateOrAddDB(
      itemProcess({ item_id: 91271, name: 'Capsule', image_id: 'capsule' }),
      newCtx()
    );

    expect(result?.item_id).toBe(91271);
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });

  test('a report without item_id is still flagged', async () => {
    mockPending(DUPLICATE_NAME);
    mockFindMany(variants);

    const result = await updateOrAddDB(
      itemProcess({ name: 'Capsule', image_id: 'capsule' }),
      newCtx()
    );

    expect(result).toBeUndefined();
    expect(prismaMock.itemProcess.update).toHaveBeenCalledWith({
      data: { manual_check: DUPLICATE_NAME },
      where: { internal_id: 1 },
    });
  });

  test('any other pending manual check still blocks a report with an item_id', async () => {
    mockPending(DUPLICATE_NAME, 'unreleased');
    mockFindMany(variants);

    const result = await updateOrAddDB(
      itemProcess({ item_id: 91271, name: 'Capsule', image_id: 'capsule' }),
      newCtx()
    );

    expect(result).toBeUndefined();
    expect(prismaMock.itemProcess.update).toHaveBeenCalledWith({
      data: { manual_check: 'unreleased' },
      where: { internal_id: 1 },
    });
  });
});
