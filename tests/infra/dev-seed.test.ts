import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  assertNoForbiddenKeys,
  DEV_SEED_SCHEMA_VERSION,
  isLocalDatabaseUrl,
  shiftFixtureDates,
  type DevSeedFixture,
} from '../../prisma/fixtures/devSeedTypes';
import {
  expectValidDevSeed,
  findBrokenRelations,
  findSchemaChanges,
  readDevSeed,
} from '../fixtures/devSeedChecks';

const BUNDLED_FIXTURE = resolve(import.meta.dirname, '../../prisma/fixtures/dev-seed.json.gz');

function makeEmptyFixture(exportedAt: string): DevSeedFixture {
  return {
    schemaVersion: DEV_SEED_SCHEMA_VERSION,
    exportedAt,
    tables: {
      items: [],
      itemColor: [],
      itemPrices: [],
      manualPriceMarker: [],
      manualPriceMarkerItem: [],
      saleStats: [],
      lastSeen: [],
      itemEffect: [],
      bdEffects: [],
      wearableData: [],
      ncMallData: [],
      ncValues: [],
      owlsPrice: [],
      openableItems: [],
      itemRecipes: [],
      itemIngredients: [],
      userList: [],
      listItems: [],
      listContext: [],
      listContextItem: [],
      avatarSolution: [],
      petColor: [],
      colorSpecies: [],
      petStyle: [],
      petStyleAvailability: [],
      petpetSpecies: [],
      petpetColorCatalog: [],
      petpetColors: [],
    },
  };
}

describe('bundled dev seed', () => {
  test('has the main tables and no broken relation', () => {
    expectValidDevSeed(BUNDLED_FIXTURE);
  });

  test('matches the Prisma schema', () => {
    expect(
      findSchemaChanges(readDevSeed(BUNDLED_FIXTURE)),
      'The schema changed: update prisma/fixtures/devSeedTypes.ts and scripts/export-dev-seed.ts, ' +
        'then run `yarn seed:export`. Columns that should stay out of the sample go in ' +
        'IGNORED_COLUMNS (tests/fixtures/devSeedChecks.ts).'
    ).toEqual([]);
  });

  test('findBrokenRelations reports rows whose target is missing', () => {
    const fixture = makeEmptyFixture('2026-01-01T00:00:00.000Z');
    fixture.tables.bdEffects = [{ internal_id: 1, item_iid: 99, type: 'attack', value: 1 }] as any;

    expect(findBrokenRelations(fixture)).toEqual(['bdEffects.item_iid = 99 is not in items']);
  });
});

describe('devSeedTypes privacy & safety guards', () => {
  test('assertNoForbiddenKeys allows clean fixture', () => {
    const fixture = makeEmptyFixture('2026-01-01T00:00:00.000Z');
    expect(() => assertNoForbiddenKeys(fixture)).not.toThrow();
  });

  test.each(['email', 'ip_address', 'owner', 'ownerHash', 'neo_user', 'secret', 'api_key'])(
    'assertNoForbiddenKeys rejects nested forbidden key "%s"',
    (forbiddenKey) => {
      const payload = {
        tables: {
          items: [{ internal_id: 1, nested: { [forbiddenKey]: 'leak' } }],
        },
      };

      expect(() => assertNoForbiddenKeys(payload)).toThrow(forbiddenKey);
    }
  );

  test('isLocalDatabaseUrl accepts localhost and rejects remote hosts', () => {
    expect(isLocalDatabaseUrl('mysql://db_user:db_pass@localhost:3306/itemdb')).toBe(true);
    expect(isLocalDatabaseUrl('mysql://db_user:db_pass@127.0.0.1:3306/itemdb')).toBe(true);
    expect(isLocalDatabaseUrl('mysql://user:pass@db.itemdb.com.br:3306/itemdb')).toBe(false);
    expect(isLocalDatabaseUrl('mysql://user:pass@10.0.0.5:3306/itemdb')).toBe(false);
    expect(isLocalDatabaseUrl('not-a-url')).toBe(false);
  });

  test('shiftFixtureDates moves recent dates forward while keeping old item addedAt intact', () => {
    const base = makeEmptyFixture('2026-01-10T00:00:00.000Z');
    base.tables.items = [
      {
        internal_id: 1,
        item_id: 100,
        name: 'Recent Item',
        description: null,
        image: null,
        image_id: null,
        category: null,
        rarity: 80,
        weight: 1,
        type: 'np',
        est_val: 100,
        specialType: null,
        releaseDate: null,
        retiredDate: null,
        status: 'active',
        comment: null,
        slug: 'recent-item',
        addedAt: '2026-01-05T00:00:00.000Z',
        updatedAt: '2026-01-05T00:00:00.000Z',
        isNC: false,
        isWearable: false,
        isNeohome: false,
        isBD: false,
        canRead: 'unknown',
        canEat: 'unknown',
        canPlay: 'unknown',
        canOpen: 'unknown',
        imgCacheOverride: null,
        flags: null,
        canonical_id: null,
      },
      {
        internal_id: 2,
        item_id: 200,
        name: 'Old Item',
        description: null,
        image: null,
        image_id: null,
        category: null,
        rarity: 80,
        weight: 1,
        type: 'np',
        est_val: 100,
        specialType: null,
        releaseDate: null,
        retiredDate: null,
        status: 'active',
        comment: null,
        slug: 'old-item',
        addedAt: '2023-05-01T00:00:00.000Z',
        updatedAt: '2023-05-01T00:00:00.000Z',
        isNC: false,
        isWearable: false,
        isNeohome: false,
        isBD: false,
        canRead: 'unknown',
        canEat: 'unknown',
        canPlay: 'unknown',
        canOpen: 'unknown',
        imgCacheOverride: null,
        flags: null,
        canonical_id: null,
      },
    ];
    base.tables.itemPrices = [
      {
        internal_id: 10,
        price: '5000',
        newPrice: null,
        addedAt: '2026-01-09T00:00:00.000Z',
        processedAt: '2026-01-09T00:00:00.000Z',
        isLatest: true,
        manual_check: null,
        noInflation_id: null,
        usedProcessIDs: '',
        item_iid: 1,
        priceContext: null,
      },
    ];

    const shifted = shiftFixtureDates(base, new Date('2026-01-20T00:00:00.000Z'));

    // +10 days shift
    expect(shifted.tables.items[0].addedAt).toBe('2026-01-15T00:00:00.000Z');
    // Older than 60d window — untouched
    expect(shifted.tables.items[1].addedAt).toBe('2023-05-01T00:00:00.000Z');
    // Price history shifted +10 days
    expect(shifted.tables.itemPrices[0].addedAt).toBe('2026-01-19T00:00:00.000Z');
  });
});
