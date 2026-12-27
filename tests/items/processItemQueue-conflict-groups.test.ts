import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  itemProcess: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  items: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    createMany: vi.fn(),
  },
  itemColor: {
    createMany: vi.fn(),
  },
  openableQueue: {
    findMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock('@utils/prisma', () => ({
  default: prismaMock,
}));

vi.mock('@utils/item/detectWearable', () => ({
  detectWearable: vi.fn().mockResolvedValue(false),
}));

vi.mock('@utils/item/itemColorThief', () => ({
  getColorThiefItemColors: vi.fn().mockResolvedValue([]),
}));

vi.mock('@utils/item/revalidateItem', () => ({
  revalidateAppCache: vi.fn(),
  HomeRevalidateTags: {},
}));

vi.mock('@pages/api/v1/items/open', () => ({
  processOpenableItems: vi.fn(),
}));

vi.mock('@utils/discord-hooks', () => ({
  sendNewItemsHook: vi.fn(),
}));

vi.mock('@pages/api/v1/lists/sync', () => ({
  syncAllDynamicLists: vi.fn(),
}));

vi.mock('@services/ActionLogService', () => ({
  LogService: { createLog: vi.fn() },
}));

import type { ItemProcess, Items } from '@prisma/generated/client';
import { processItemProcessQueue } from '@utils/item/processItemQueue';

const itemProcess = (overrides: Partial<ItemProcess> = {}): ItemProcess =>
  ({
    internal_id: 1,
    item_id: null,
    name: 'Yellow Snomorg',
    description: 'Although not the brightest of Petpets',
    image: 'https://images.neopets.com/items/petpet_snomorg_yellow.gif',
    image_id: 'petpet_snomorg_yellow',
    category: 'Spooky Petpet',
    rarity: 180,
    weight: null,
    isNC: false,
    isBD: false,
    type: 'np',
    est_val: null,
    specialType: null,
    status: 'active',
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

const dbItem = (): Partial<Items> => ({
  internal_id: 45934,
  item_id: 19294,
  name: 'Yellow Snomorg',
  description: 'Although not the brightest of Petpets',
  image: 'https://images.neopets.com/items/petpet_snomorg_yellow.gif',
  image_id: 'petpet_snomorg_yellow',
  category: 'Spooky Petpet',
  rarity: 180,
  weight: 1,
  est_val: 15730,
});

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.itemProcess.findFirst.mockResolvedValue(null);
  prismaMock.openableQueue.findMany.mockResolvedValue([]);
  prismaMock.$transaction.mockResolvedValue([{ count: 0 }, { count: 0 }, { count: 0 }]);
  prismaMock.items.findMany.mockImplementation(
    async ({ where }: { where: Record<string, unknown> }) => ('slug' in where ? [] : [dbItem()])
  );
});

// Mirror the real pending-manual-check lookup: once a row is flagged, later rows inherit it.
function trackPendingManualChecks() {
  const flagged: { internal_id: number; manual_check: string }[] = [];
  prismaMock.itemProcess.update.mockImplementation(
    async ({ data, where }: { data: { manual_check: string }; where: { internal_id: number } }) => {
      flagged.push({ internal_id: where.internal_id, manual_check: data.manual_check });
    }
  );
  prismaMock.itemProcess.findFirst.mockImplementation(async () => flagged[0] ?? null);
  return flagged;
}

describe('processItemProcessQueue same name with different item ids', () => {
  const createdItems = () => prismaMock.items.createMany.mock.calls[0][0].data as Partial<Items>[];
  const processedIds = () =>
    prismaMock.itemProcess.updateMany.mock.calls[0][0].where.internal_id.in as number[];

  test('creates one item per item_id, each with its own slug', async () => {
    prismaMock.items.findMany.mockResolvedValue([]);
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 100 }),
      itemProcess({ internal_id: 11, item_id: 200 }),
      itemProcess({ internal_id: 12, item_id: 300 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(createdItems().map(({ item_id, slug }) => ({ item_id, slug }))).toEqual([
      { item_id: 100, slug: 'yellow-snomorg' },
      { item_id: 200, slug: 'yellow-snomorg-2' },
      { item_id: 300, slug: 'yellow-snomorg-3' },
    ]);
    expect(processedIds()).toEqual([10, 11, 12]);
  });

  test('still merges rows that share an item_id', async () => {
    prismaMock.items.findMany.mockResolvedValue([]);
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 100, weight: null }),
      itemProcess({ internal_id: 11, item_id: 200, weight: 7 }),
      itemProcess({ internal_id: 12, item_id: 100, weight: 3 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(createdItems().map(({ item_id, weight }) => ({ item_id, weight }))).toEqual([
      { item_id: 100, weight: 3 },
      { item_id: 200, weight: 7 },
    ]);
  });

  test('creates the new item_id when the other one already exists', async () => {
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 19294 }),
      itemProcess({ internal_id: 11, item_id: 200 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(createdItems().map((x) => x.item_id)).toEqual([200]);
  });

  test('only the first item_id fills an existing item that has none', async () => {
    const stored = { ...dbItem(), item_id: null as number | null };
    prismaMock.items.findMany.mockImplementation(
      async ({ where }: { where: Record<string, unknown> }) =>
        'slug' in where ? [{ slug: 'yellow-snomorg' }] : [{ ...stored }]
    );
    prismaMock.items.update.mockImplementationOnce(
      async ({ data }: { data: { item_id: number } }) => {
        stored.item_id = data.item_id;
      }
    );
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 100 }),
      itemProcess({ internal_id: 11, item_id: 200 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(stored.item_id).toBe(100);
    expect(prismaMock.items.update).toHaveBeenCalledTimes(1);
    expect(createdItems().map((x) => x.item_id)).toEqual([200]);
  });

  test('leaves rows without item_id in the queue when there are several ids', async () => {
    prismaMock.items.findMany.mockResolvedValue([]);
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: null }),
      itemProcess({ internal_id: 11, item_id: 100 }),
      itemProcess({ internal_id: 12, item_id: 200 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(createdItems().map((x) => x.item_id)).toEqual([100, 200]);
    expect(processedIds()).toEqual([11, 12]);
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });

  test('a row without item_id joins the only item_id of the batch', async () => {
    prismaMock.items.findMany.mockResolvedValue([]);
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: null }),
      itemProcess({ internal_id: 11, item_id: 100 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(createdItems().map((x) => x.item_id)).toEqual([100]);
    expect(processedIds()).toEqual([10, 11]);
  });
});

describe('processItemProcessQueue conflicting groups', () => {
  test('applies the non-conflicting row and flags only the row with the conflicting value', async () => {
    const flagged = trackPendingManualChecks();
    prismaMock.items.findMany.mockImplementation(
      async ({ where }: { where: Record<string, unknown> }) =>
        'slug' in where ? [] : [{ ...dbItem(), rarity: null }]
    );
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 19294, weight: null, rarity: 180 }),
      itemProcess({ internal_id: 11, item_id: null, weight: 3, rarity: null }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(prismaMock.items.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.items.update.mock.calls[0][0].data).toMatchObject({ rarity: 180, weight: 1 });
    expect(flagged).toEqual([
      { internal_id: 11, manual_check: "'weight' Merge Conflict with (45934)" },
    ]);
  });

  test('a merged group without conflict is applied once with the merged data', async () => {
    prismaMock.items.findMany.mockImplementation(
      async ({ where }: { where: Record<string, unknown> }) =>
        'slug' in where ? [] : [{ ...dbItem(), rarity: null, weight: null }]
    );
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 19294, weight: null, rarity: 180 }),
      itemProcess({ internal_id: 11, item_id: null, weight: 3, rarity: null }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(prismaMock.items.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.items.update.mock.calls[0][0].data).toMatchObject({ rarity: 180, weight: 3 });
    expect(prismaMock.itemProcess.update).not.toHaveBeenCalled();
  });

  test('each row is flagged with its own conflicting value', async () => {
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 19294, weight: 3 }),
      itemProcess({ internal_id: 11, item_id: null, rarity: 99 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(prismaMock.itemProcess.update.mock.calls.map(([call]) => call)).toEqual([
      {
        data: { manual_check: "'rarity' Merge Conflict with (45934)" },
        where: { internal_id: 11 },
      },
      {
        data: { manual_check: "'weight' Merge Conflict with (45934)" },
        where: { internal_id: 10 },
      },
    ]);
  });

  test('single rows keep the regular manual check flow', async () => {
    prismaMock.itemProcess.findMany.mockResolvedValue([
      itemProcess({ internal_id: 10, item_id: 19294, weight: 3 }),
    ]);

    await processItemProcessQueue({ skipColors: true });

    expect(prismaMock.itemProcess.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.itemProcess.update).toHaveBeenCalledWith({
      data: { manual_check: "'weight' Merge Conflict with (45934)" },
      where: { internal_id: 10 },
    });
  });
});
