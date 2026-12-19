import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Prisma } from '@prisma/generated/client';
import { expect } from 'vitest';
import {
  assertNoForbiddenKeys,
  DEV_SEED_SCHEMA_VERSION,
  type DevSeedFixture,
} from '../../prisma/fixtures/devSeedTypes';

type TableName = keyof DevSeedFixture['tables'];

/** Foreign keys between fixture tables: [table, column, referenced table, referenced column]. */
const RELATIONS: [TableName, string, TableName, string][] = [
  ['items', 'canonical_id', 'items', 'internal_id'],
  ['itemPrices', 'item_iid', 'items', 'internal_id'],
  ['manualPriceMarkerItem', 'item_iid', 'items', 'internal_id'],
  ['manualPriceMarkerItem', 'marker_id', 'manualPriceMarker', 'internal_id'],
  ['saleStats', 'item_iid', 'items', 'internal_id'],
  ['lastSeen', 'item_iid', 'items', 'internal_id'],
  ['itemEffect', 'item_iid', 'items', 'internal_id'],
  ['bdEffects', 'item_iid', 'items', 'internal_id'],
  ['wearableData', 'item_iid', 'items', 'internal_id'],
  ['ncMallData', 'item_iid', 'items', 'internal_id'],
  ['ncValues', 'item_iid', 'items', 'internal_id'],
  ['owlsPrice', 'item_iid', 'items', 'internal_id'],
  ['openableItems', 'item_iid', 'items', 'internal_id'],
  ['openableItems', 'parent_iid', 'items', 'internal_id'],
  ['itemRecipes', 'result_iid', 'items', 'internal_id'],
  ['itemIngredients', 'item_iid', 'items', 'internal_id'],
  ['itemIngredients', 'recipe_id', 'itemRecipes', 'internal_id'],
  ['listItems', 'item_iid', 'items', 'internal_id'],
  ['listItems', 'list_id', 'userList', 'internal_id'],
  ['listContext', 'list_id', 'userList', 'internal_id'],
  ['listContextItem', 'context_id', 'listContext', 'internal_id'],
  ['listContextItem', 'listItem_id', 'listItems', 'internal_id'],
  ['avatarSolution', 'item_iid', 'items', 'internal_id'],
  ['avatarSolution', 'list_id', 'userList', 'internal_id'],
  ['petStyle', 'item_iid', 'items', 'internal_id'],
  ['petStyleAvailability', 'style_id', 'petStyle', 'internal_id'],
  ['petpetColors', 'item_iid', 'items', 'internal_id'],
];

/** Columns left out of the sample on purpose. */
const IGNORED_COLUMNS = new Set(['openableItems.ip_address']);

/** Without these the main pages of a local copy are empty. */
const REQUIRED_TABLES: TableName[] = [
  'items',
  'itemColor',
  'itemPrices',
  'ncMallData',
  'openableItems',
  'userList',
  'listItems',
  'petColor',
];

/**
 * The seed inserts with `skipDuplicates` (INSERT IGNORE), so MariaDB drops rows with a broken
 * relation without any error: they have to be caught here.
 */
export function findBrokenRelations(fixture: DevSeedFixture): string[] {
  const tables = fixture.tables as Record<TableName, Record<string, unknown>[]>;

  return RELATIONS.flatMap(([table, column, target, targetColumn]) => {
    const targetIds = new Set(tables[target].map((row) => row[targetColumn]));

    return tables[table]
      .filter((row) => row[column] === undefined || (row[column] && !targetIds.has(row[column])))
      .map((row) => `${table}.${column} = ${row[column]} is not in ${target}`);
  });
}

/** What to do for each column that differs between the Prisma schema and the sample. */
export function findSchemaChanges(fixture: DevSeedFixture): string[] {
  const schemaEnums = Object.entries(Prisma).filter(([key]) => key.endsWith('ScalarFieldEnum'));

  return Object.entries(fixture.tables).flatMap(([table, rows]) => {
    const enumName = `${table}ScalarFieldEnum`.toLowerCase();
    const schemaEnum = schemaEnums.find(([key]) => key.toLowerCase() === enumName)?.[1];
    if (!schemaEnum) return [`${table}: no longer in the schema`];

    const schemaColumns = Object.keys(schemaEnum);
    const seedColumns = new Set((rows as object[]).flatMap((row) => Object.keys(row)));

    return [
      ...schemaColumns
        .filter((col) => !seedColumns.has(col) && !IGNORED_COLUMNS.has(`${table}.${col}`))
        .map((col) => `${table}.${col}: new in the schema`),
      ...[...seedColumns]
        .filter((col) => !schemaColumns.includes(col))
        .map((col) => `${table}.${col}: no longer in the schema`),
    ];
  });
}

export const readDevSeed = (path: string) =>
  JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as DevSeedFixture;

export function expectValidDevSeed(path: string) {
  const fixture = readDevSeed(path);

  expect(fixture.schemaVersion).toBe(DEV_SEED_SCHEMA_VERSION);
  expect(() => assertNoForbiddenKeys(fixture)).not.toThrow();
  expect(REQUIRED_TABLES.filter((table) => !fixture.tables[table]?.length)).toEqual([]);
  expect(findBrokenRelations(fixture)).toEqual([]);
}
