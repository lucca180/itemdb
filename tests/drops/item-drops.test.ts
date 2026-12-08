import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  items: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  openableItems: {
    findMany: vi.fn(),
  },
  wearableData: {
    findMany: vi.fn(),
  },
}));

const getManyItemsMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({
  default: prismaMock,
}));

vi.mock('@utils/redis', () => ({
  redis_setDataCount: vi.fn(),
}));

vi.mock('@utils/googleCloud', () => ({
  CheckAuth: vi.fn(),
}));

vi.mock('@utils/revalidateItem', () => ({
  ItemRevalidateTags: {
    drops: vi.fn(),
  },
  revalidateItem: vi.fn(),
}));

vi.mock('@pages/api/v1/items/many', () => ({
  getManyItems: getManyItemsMock,
}));

import { getItemDrops, getItemParent } from '@pages/api/v1/items/[id_name]/drops';
import {
  AUTHORITATIVE_OPENING_IDS,
  CAPSULE_CONTENTS_SYNC_OPENING_ID,
  NC_DROP_SUPPORT,
  NP_DROP_SUPPORT_RULES,
} from '@utils/item/itemDropEvidence';

const PARENT_ITEM_ID = 10;
const INVERSE_PARENT_ITEM_ID = 20;
const ACCEPTED_DROP_ID = 101;
const REJECTED_DROP_ID = 102;
const NP_NEUTRAL_SUPPORT = NP_DROP_SUPPORT_RULES.neutral.minimum;

const item = (isNC: boolean) => ({
  internal_id: PARENT_ITEM_ID,
  name: 'Test Container',
  flags: null,
  isNC,
  canOpen: 'true',
  canPlay: 'unknown',
  canEat: 'unknown',
  canRead: 'unknown',
});

const drop = (
  opening_id: string,
  item_iid: number,
  overrides: Partial<{
    notes: string | null;
    prizePool: string | null;
    limitedEdition: boolean;
    isManual: boolean;
  }> = {}
) => ({
  internal_id: Math.random(),
  parent_iid: PARENT_ITEM_ID,
  opening_id,
  item_iid,
  ip_address: null,
  addedAt: new Date(),
  notes: overrides.notes ?? null,
  prizePool: overrides.prizePool ?? null,
  limitedEdition: overrides.limitedEdition ?? false,
  isManual: overrides.isManual ?? false,
});

const communityDrops = (count: number, itemId: number, prefix = 'opening') =>
  Array.from({ length: count }, (_, index) => drop(`${prefix}-${index + 1}`, itemId));

describe('getItemDrops statistical filtering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.wearableData.findMany.mockResolvedValue([]);
    getManyItemsMock.mockResolvedValue({});
  });

  test('filters rejected community candidates before building pools and odds', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(false));
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...communityDrops(NP_NEUTRAL_SUPPORT, ACCEPTED_DROP_ID),
      drop('other-opening', REJECTED_DROP_ID),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(Object.keys(result?.drops ?? {})).toEqual([String(ACCEPTED_DROP_ID)]);
    expect(result?.pools.unknown.items).toEqual([ACCEPTED_DROP_ID]);
  });

  test('uses the configured NC support in the endpoint calculation', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(true));
    prismaMock.openableItems.findMany.mockResolvedValue(
      communityDrops(Math.max(0, NC_DROP_SUPPORT - 1), ACCEPTED_DROP_ID)
    );

    expect(await getItemDrops(PARENT_ITEM_ID)).toBeNull();

    prismaMock.openableItems.findMany.mockResolvedValue(
      communityDrops(NC_DROP_SUPPORT, ACCEPTED_DROP_ID)
    );

    expect(Object.keys((await getItemDrops(PARENT_ITEM_ID))?.drops ?? {})).toEqual([
      String(ACCEPTED_DROP_ID),
    ]);
  });

  test('keeps authoritative drops without releasing unrelated candidates', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(false));
    prismaMock.openableItems.findMany.mockResolvedValue([
      drop(AUTHORITATIVE_OPENING_IDS[0], ACCEPTED_DROP_ID, {
        prizePool: 'normal',
        isManual: true,
      }),
      drop('opening-1', REJECTED_DROP_ID),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(Object.keys(result?.drops ?? {})).toEqual([String(ACCEPTED_DROP_ID)]);
    expect(result?.drops[REJECTED_DROP_ID]).toBeUndefined();
  });

  test('marks a manual LE drop without turning its pool into an LE pool', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(true));
    prismaMock.openableItems.findMany.mockResolvedValue([
      drop(AUTHORITATIVE_OPENING_IDS[0], ACCEPTED_DROP_ID, {
        prizePool: 'normal',
        isManual: true,
        limitedEdition: true,
      }),
      drop(AUTHORITATIVE_OPENING_IDS[0], REJECTED_DROP_ID, {
        prizePool: 'normal',
        isManual: true,
      }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.normal.isLE).toBe(false);
    expect(result?.drops[ACCEPTED_DROP_ID].isLE).toBe(true);
    expect(result?.drops[REJECTED_DROP_ID].isLE).toBe(false);
  });

  test('treats synced category pools as a category choice', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(true));
    prismaMock.openableItems.findMany.mockResolvedValue([
      drop(CAPSULE_CONTENTS_SYNC_OPENING_ID, ACCEPTED_DROP_ID, { prizePool: 'clothing' }),
      drop(CAPSULE_CONTENTS_SYNC_OPENING_ID, REJECTED_DROP_ID, { prizePool: 'trinkets' }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.isChoice).toBe(true);
    expect(Object.keys(result?.pools ?? {}).sort()).toEqual(['clothing', 'trinkets']);
  });

  test('does not treat a non-category manual pool as a choice', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(true));
    prismaMock.openableItems.findMany.mockResolvedValue([
      drop(AUTHORITATIVE_OPENING_IDS[0], ACCEPTED_DROP_ID, { prizePool: 'normal', isManual: true }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.isChoice).toBe(false);
  });

  test('uses the same statistical acceptance for inverse parent results', async () => {
    prismaMock.$queryRaw
      // The item's rows in its parents
      .mockResolvedValueOnce(
        communityDrops(NP_NEUTRAL_SUPPORT, ACCEPTED_DROP_ID).map((row) => ({
          ...row,
          parent_iid: INVERSE_PARENT_ITEM_ID,
          parent_flags: null,
          parent_name: 'Parent Container',
        }))
      )
      // Evidence counts per parent: the support openings plus 'other-opening'
      .mockResolvedValueOnce([
        {
          parent_iid: INVERSE_PARENT_ITEM_ID,
          openingCount: BigInt(NP_NEUTRAL_SUPPORT + 1),
          support: BigInt(NP_NEUTRAL_SUPPORT),
          authoritative: 0,
        },
      ]);
    prismaMock.items.findMany.mockResolvedValue([
      {
        ...item(false),
        internal_id: INVERSE_PARENT_ITEM_ID,
        name: 'Parent Container',
      },
    ]);
    getManyItemsMock.mockResolvedValue({
      [INVERSE_PARENT_ITEM_ID]: {
        internal_id: INVERSE_PARENT_ITEM_ID,
        item_id: INVERSE_PARENT_ITEM_ID,
      },
    });

    const result = await getItemParent(101);

    expect(result.parents_iid).toEqual([INVERSE_PARENT_ITEM_ID]);
    expect(result.itemData).toEqual([
      {
        internal_id: INVERSE_PARENT_ITEM_ID,
        item_id: INVERSE_PARENT_ITEM_ID,
      },
    ]);
  });
});

describe('getItemDrops limited edition pools', () => {
  const REGULAR_IDS = [201, 202, 203];
  const LE_ID = 204;

  const regularOpenings = (perItem: number, extra?: (opening: string) => number[]) =>
    REGULAR_IDS.flatMap((id) =>
      Array.from({ length: perItem }, (_, index) => {
        const opening = `regular-${id}-${index}`;
        return [
          drop(opening, id),
          ...(extra?.(opening) ?? []).map((extraId) => drop(opening, extraId)),
        ];
      }).flat()
    );

  const leOpenings = (count: number, withRegular: boolean) =>
    Array.from({ length: count }, (_, index) => {
      const opening = `le-${index}`;
      return [
        ...(withRegular ? [drop(opening, REGULAR_IDS[0])] : []),
        drop(opening, LE_ID, { limitedEdition: true }),
      ];
    }).flat();

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.wearableData.findMany.mockResolvedValue([]);
    getManyItemsMock.mockResolvedValue({});
    prismaMock.items.findFirst.mockResolvedValue(item(false));
  });

  test('keeps a LE that replaces a regular drop in the same pool', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...regularOpenings(10),
      ...leOpenings(6, false),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(Object.keys(result?.pools ?? {})).toEqual(['unknown']);
    expect(result?.pools.unknown.items).toContain(LE_ID);
    expect(result?.drops[LE_ID].isLE).toBe(true);
  });

  test('keeps a separate LE pool when the LE is an extra roll', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...regularOpenings(10),
      ...leOpenings(6, true),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.le.items).toEqual([LE_ID]);
    expect(result?.pools.unknown.items).not.toContain(LE_ID);
  });

  test('keeps a separate LE pool while there are too few LE openings to compare', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...regularOpenings(10),
      ...leOpenings(2, false),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.le.items).toEqual([LE_ID]);
  });

  test('treats synced LE bonus items without openings as a chance at one LE', async () => {
    prismaMock.items.findFirst.mockResolvedValue(item(true));
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...REGULAR_IDS.map((id) => drop(CAPSULE_CONTENTS_SYNC_OPENING_ID, id)),
      drop(CAPSULE_CONTENTS_SYNC_OPENING_ID, LE_ID, { limitedEdition: true }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.le.items).toEqual([LE_ID]);
    expect(result?.pools.le.isChance).toBe(true);
    expect(result?.pools.le.minDrop).toBe(1);
    expect(result?.pools.le.maxDrop).toBe(1);
    expect(result?.pools.unknown.isChance).toBe(false);
  });

  test('keeps the community LE chance when synced LE rows have openings', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...regularOpenings(10),
      ...leOpenings(6, true),
      drop(CAPSULE_CONTENTS_SYNC_OPENING_ID, LE_ID, { limitedEdition: true }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.le.isChance).toBe(true);
    expect(result?.pools.le.openings).toBe(6);
    expect(result?.pools.le.maxDrop).toBe(1);
  });

  test('does not override a LE pinned to a pool by name', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...regularOpenings(10),
      ...leOpenings(6, false),
      drop(AUTHORITATIVE_OPENING_IDS[0], LE_ID, { prizePool: 'le-chance-1-1', isManual: true }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools['le-chance-1-1'].items).toEqual([LE_ID]);
    expect(result?.pools['le-chance-1-1'].isLE).toBe(true);
  });
});

describe('getItemDrops grams', () => {
  const REGULAR_IDS = [301, 302, 303, 304];
  const ROTATING_ID = 305;

  /** Each opening offers the regulars (and the rotating option in the first `rotating` ones). */
  const gramOpenings = (count: number, rotating = 0) =>
    Array.from({ length: count }, (_, index) => {
      const opening = `gram-${index}`;
      const offered = [...REGULAR_IDS, ...(index < rotating ? [ROTATING_ID] : [])];
      const picked = index < rotating ? ROTATING_ID : REGULAR_IDS[index % REGULAR_IDS.length];

      return [
        drop(opening, picked, { notes: 'gram' }),
        ...offered.map((id) => drop(opening, id, { notes: 'gramOption' })),
      ];
    }).flat();

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.wearableData.findMany.mockResolvedValue([]);
    prismaMock.items.findFirst.mockResolvedValue({ ...item(true), name: 'Test Right Hand Gram' });
    prismaMock.items.findMany.mockResolvedValue(
      [...REGULAR_IDS, ROTATING_ID].map((id) => ({ internal_id: id, addedAt: new Date(0) }))
    );
  });

  test('detects a gram without pools and does not count options as drops', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue(gramOpenings(12));

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.isGram).toBe(true);
    expect(Object.keys(result?.pools ?? {})).toEqual(['unknown']);
    expect(result?.pools.unknown).toMatchObject({ minDrop: 1, maxDrop: 1 });
    expect(Object.values(result?.drops ?? {}).every((d) => d.dropRate === 0)).toBe(true);
  });

  test('treats options offered in only some openings as the LE chance pool', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue(gramOpenings(20, 4));

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.drops[ROTATING_ID].isLE).toBe(true);
    expect(result?.hasLE).toBe(true);
    expect(result?.pools.le).toMatchObject({
      items: [ROTATING_ID],
      isChance: true,
      isLE: true,
      offerChance: 20,
    });
    expect(result?.pools.unknown.items).not.toContain(ROTATING_ID);
  });

  test('keeps manual pools and uses the offer rate as the LE chance', async () => {
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...gramOpenings(20, 4),
      ...REGULAR_IDS.map((id) =>
        drop(AUTHORITATIVE_OPENING_IDS[0], id, { prizePool: 'gram-1-1', isManual: true })
      ),
      drop(AUTHORITATIVE_OPENING_IDS[0], ROTATING_ID, {
        prizePool: 'gram-le-1-1',
        isManual: true,
      }),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.le).toBeUndefined();
    expect(result?.pools['gram-le-1-1'].offerChance).toBe(20);
    expect(result?.pools['gram-1-1'].offerChance).toBeUndefined();
  });
});

describe('getItemDrops repeated items in one opening', () => {
  const BASIC_GIFT_BOX_ID = 65354;
  const REGULAR_DROP_ID = 301;

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.wearableData.findMany.mockResolvedValue([]);
    getManyItemsMock.mockResolvedValue({});
  });

  test('counts each copy of a repeated item toward the pool min/max (GBMC gift boxes)', async () => {
    prismaMock.items.findFirst.mockResolvedValue({
      ...item(true),
      name: 'Test Gift Box Mystery Capsule',
    });

    const opening = (id: string, boxes: number) => [
      drop(id, REGULAR_DROP_ID),
      ...Array.from({ length: boxes }, () => drop(id, BASIC_GIFT_BOX_ID)),
    ];

    prismaMock.openableItems.findMany.mockResolvedValue([
      ...opening('a', 4),
      ...opening('b', 4),
      ...opening('c', 5),
      ...opening('d', 5),
      ...opening('e', 6),
      ...opening('f', 6),
    ]);

    const result = await getItemDrops(PARENT_ITEM_ID);

    expect(result?.pools.giftbox.minDrop).toBe(4);
    expect(result?.pools.giftbox.maxDrop).toBe(6);
    expect(result?.drops[BASIC_GIFT_BOX_ID].dropRate).toBe(100);
    expect(result?.isGBC).toBe(true);
  });
});

describe('getItemDrops no-unknown flag', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.wearableData.findMany.mockResolvedValue([]);
    getManyItemsMock.mockResolvedValue({});
  });

  test('hides unknown pool by default when no-unknown flag is set, but includes it with includeUnknown', async () => {
    prismaMock.items.findFirst.mockResolvedValue({
      ...item(true),
      flags: 'no-unknown',
    });
    prismaMock.openableItems.findMany.mockResolvedValue([
      ...communityDrops(NC_DROP_SUPPORT, ACCEPTED_DROP_ID),
      drop(AUTHORITATIVE_OPENING_IDS[0], REJECTED_DROP_ID, { prizePool: 'normal', isManual: true }),
    ]);

    const publicResult = await getItemDrops(PARENT_ITEM_ID);
    expect(publicResult?.pools.unknown).toBeUndefined();
    expect(publicResult?.pools.normal.items).toEqual([REJECTED_DROP_ID]);

    const adminResult = await getItemDrops(PARENT_ITEM_ID, { includeUnknown: true });
    expect(adminResult?.pools.unknown.items).toEqual([ACCEPTED_DROP_ID]);
    expect(adminResult?.drops[ACCEPTED_DROP_ID]).toBeDefined();
    expect(adminResult?.pools.normal.items).toEqual([REJECTED_DROP_ID]);
  });
});
