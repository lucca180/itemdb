import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { SYSTEM_USER_ID, type DevSeedFixture } from '../../prisma/fixtures/devSeedTypes';
import { expectValidDevSeed } from '../fixtures/devSeedChecks';

/**
 * In-memory tables behind the real `scripts/export-dev-seed.ts`. Only `findMany` exists, so the
 * export fails if it ever tries to write. Rows carry private columns on purpose: the export must
 * leave them out.
 */
const db = vi.hoisted(() => {
  const date = new Date('2026-12-01T00:00:00Z');
  const dates = { addedAt: date, updatedAt: date };
  const PRIVATE = 'private-user-data';

  const item = (internal_id: number, overrides: Record<string, unknown> = {}) => ({
    internal_id,
    name: `Item ${internal_id}`,
    image_id: `image_${internal_id}`,
    type: 'np',
    status: 'active',
    rarity: 50,
    category: 'Other',
    canOpen: 'false',
    canonical_id: null,
    ...dates,
    ...overrides,
  });

  // Items 1-12 fill the "latest items" slice; the next ones are only reachable through a relation
  const PARENT = 101;
  const DROP = 102;
  const CANONICAL = 103;
  const RECIPE_RESULT = 104;
  const INGREDIENT = 105;
  const LIST_ITEM = 106;
  const MISSING = 999;

  const tables: Record<string, Record<string, any>[]> = {
    items: [
      ...Array.from({ length: 12 }, (_, i) => item(i + 1)),
      item(PARENT, { canOpen: 'true' }),
      item(DROP, { canonical_id: CANONICAL }),
      item(CANONICAL),
      item(RECIPE_RESULT),
      item(INGREDIENT),
      item(LIST_ITEM),
      item(107),
    ],
    itemColor: [{ internal_id: 1, image_id: 'image_1', type: 'vibrant' }],
    itemPrices: Array.from({ length: 15 }, (_, i) => ({
      internal_id: i + 1,
      item_iid: 1,
      price: 1000 + i,
      newPrice: null,
      addedAt: date,
      processedAt: date,
      isLatest: i === 0 ? true : null,
      usedProcessIDs: PRIVATE,
    })),
    saleStats: [{ internal_id: 1, item_iid: 1, isLatest: true, addedAt: date }],
    lastSeen: [{ internal_id: 1, item_iid: 1, type: 'sw', lastSeen: date }],
    itemEffect: [{ internal_id: 1, item_iid: 1, ...dates }],
    bdEffects: [{ internal_id: 1, item_iid: 1 }],
    wearableData: [{ internal_id: 1, item_iid: 1 }],
    ncMallData: [{ internal_id: 1, item_iid: 1, active: true, ...dates }],
    ncValues: [{ value_id: 1, item_iid: 1, isLatest: true, addedAt: date }],
    owlsPrice: [
      { internal_id: 1, item_iid: 1, isLatest: true, pricedAt: date, lastChecked: date, ...dates },
    ],
    openableItems: [
      {
        internal_id: 1,
        opening_id: 'opening',
        item_iid: DROP,
        parent_iid: PARENT,
        addedAt: date,
        ip_address: PRIVATE,
      },
    ],
    itemRecipes: [
      {
        internal_id: 1,
        result_iid: RECIPE_RESULT,
        ingredients: [{ internal_id: 1, item_iid: INGREDIENT, recipe_id: 1 }],
      },
    ],
    manualPriceMarker: [
      {
        internal_id: 1,
        title: 'Marker',
        createdBy: PRIVATE,
        startAt: date,
        createdAt: date,
        updatedAt: date,
        items: [{ internal_id: 1, marker_id: 1, item_iid: 1 }],
      },
    ],
    userList: [
      {
        internal_id: 1,
        name: 'Official list',
        user_id: PRIVATE,
        official: true,
        visibility: 'public',
        visibleItemCount: 500,
        createdAt: date,
        updatedAt: date,
      },
    ],
    listItems: [
      { internal_id: 1, list_id: 1, item_iid: LIST_ITEM, isHidden: false, ...dates },
      { internal_id: 2, list_id: 1, item_iid: 1, isHidden: true, ...dates },
      { internal_id: 3, list_id: 1, item_iid: MISSING, isHidden: false, ...dates },
    ],
    listContext: [{ internal_id: 1, list_id: 1, createdAt: date, updatedAt: date }],
    listContextItem: [{ internal_id: 1, context_id: 1, listItem_id: 1 }],
    avatarSolution: [{ internal_id: 1, list_id: 1, item_iid: MISSING, updatedAt: date }],
    petColor: [{ id: 1, name: 'Blue', addedAt: date }],
    colorSpecies: [{ internal_id: 1, species_id: 1, color_id: 1, addedAt: date }],
    petStyle: [
      {
        internal_id: 1,
        item_iid: 2,
        ...dates,
        availability: [{ internal_id: 1, style_id: 1, ...dates }],
      },
    ],
    petpetSpecies: [{ internal_id: 1, map_id: 1, ...dates }],
    petpetColorCatalog: [{ internal_id: 1, map_id: 1, ...dates }],
    petpetColors: [{ internal_id: 1, item_iid: 3, color_id: 1, petpet_id: 1 }],
  };

  /** Equality and `in` only: the other operators just narrow the sample. */
  const matches = (row: any, where: any = {}) =>
    Object.entries(where).every(([key, cond]: [string, any]) => {
      if (cond?.in) return cond.in.includes(row[key]);
      return (cond !== null && typeof cond === 'object') || (row[key] ?? null) === cond;
    });

  const pick = (row: any, select: any): any =>
    Object.fromEntries(
      Object.entries(select).map(([key, value]: [string, any]) => [
        key,
        value === true
          ? (row[key] ?? null)
          : row[key].slice(0, value.take).map((child: any) => pick(child, value.select)),
      ])
    );

  const models = Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [
      name,
      {
        findMany: async ({ where, select, take }: any) =>
          rows
            .filter((row) => matches(row, where))
            .slice(0, take)
            .map((row) => pick(row, select)),
      },
    ])
  );

  class PrismaClient {
    $disconnect = async () => {};
    constructor() {
      Object.assign(this, models);
    }
  }

  return {
    PrismaClient,
    PRIVATE,
    relatedItems: [PARENT, DROP, CANONICAL, RECIPE_RESULT, INGREDIENT, LIST_ITEM],
  };
});

vi.mock('../../prisma/generated/client', () => ({ PrismaClient: db.PrismaClient }));
vi.mock('../../utils/mariadbAdapter', () => ({ createPrismaAdapter: vi.fn() }));

describe('seed:export', () => {
  const dir = mkdtempSync(join(tmpdir(), 'itemdb-dev-seed-'));
  const outPath = join(dir, 'dev-seed.json.gz');
  const originalArgv = process.argv;
  let fixture: DevSeedFixture;

  beforeAll(async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);
    vi.stubEnv('DATABASE_URL', 'mysql://user:pass@localhost:3306/mocked');
    process.argv = ['node', 'export-dev-seed.ts', '--out', outPath];

    // The script runs on import and exits with 1 when it fails
    await import('../../scripts/export-dev-seed');
    await vi.waitFor(() => {
      expect(
        exit.mock.calls.length > 0 || log.mock.calls.flat().includes(`\nWrote ${outPath}`)
      ).toBe(true);
    });

    expect(error.mock.calls).toEqual([]);
    expect(exit).not.toHaveBeenCalled();
    fixture = JSON.parse(gunzipSync(readFileSync(outPath)).toString('utf8'));
  });

  afterAll(() => {
    process.argv = originalArgv;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  test('writes a valid file', () => {
    expect(existsSync(outPath)).toBe(true);
    expectValidDevSeed(outPath);
  });

  test('includes the items its relations need', () => {
    const ids = fixture.tables.items.map((row) => row.internal_id);

    expect(ids).toEqual(expect.arrayContaining(db.relatedItems));
  });

  test('has no private columns and gives lists and markers to the system user', () => {
    expect(JSON.stringify(fixture)).not.toContain(db.PRIVATE);
    expect(fixture.tables.userList[0].user_id).toBe(SYSTEM_USER_ID);
    expect(fixture.tables.manualPriceMarker[0].createdBy).toBe(SYSTEM_USER_ID);
  });

  test('drops rows of missing items and recounts the visible ones', () => {
    expect(fixture.tables.listItems.map((row) => row.internal_id)).toEqual([1, 2]);
    expect(fixture.tables.userList[0].visibleItemCount).toBe(1);
    expect(fixture.tables.avatarSolution[0].item_iid).toBeNull();
  });

  test('keeps the latest price when it caps the price history', () => {
    expect(fixture.tables.itemPrices).toHaveLength(10);
    expect(fixture.tables.itemPrices[0].isLatest).toBe(true);
  });
});
