import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, test } from 'vitest';
import {
  expandDyeworksEntries,
  extractDyeworksConfigJson,
  parseDyeworksConfig,
  parseDyeworksHtml,
} from '@utils/dyeworks/parseCategories';
import { diffDyeworksListMembership, imageIdFromUrl } from '@utils/dyeworks/sync';

const fixtureHtml = readFileSync(join(__dirname, '../fixtures/dyeworks-categories.html'), 'utf8');

describe('parseDyeworksHtml', () => {
  test('extracts and flattens base items from dyeworksConfig', () => {
    const items = parseDyeworksHtml(fixtureHtml);
    expect(items.length).toBe(2);
    expect(items[0]).toMatchObject({
      item_id: 52790,
      name: 'Elegant Mutant Cape',
      image: 'https://images.neopets.com/items/mall_mutant_cape.gif',
      categoryId: 1,
      categoryName: 'Accessories',
    });
    expect(items[0].colors.length).toBe(4);
    expect(items[0].colors[0]).toEqual({
      item_id: 70688,
      name: 'Dyeworks Green: Elegant Mutant Cape',
      hex: '12b532',
      image: 'https://images.neopets.com/items/mall_cape_mutantyellow.gif',
    });
  });

  test('throws when dyeworksConfig is missing', () => {
    expect(() => parseDyeworksHtml('<html></html>')).toThrow(/dyeworksConfig not found/);
  });

  test('throws when dyeworksConfig is truncated', () => {
    expect(() => parseDyeworksHtml('<script>window.dyeworksConfig = {"a":{"b":1}')).toThrow(
      /truncated/
    );
  });
});

describe('expandDyeworksEntries', () => {
  test('includes originals and color variants with the Neopets color names', () => {
    const items = parseDyeworksHtml(fixtureHtml);
    const entries = expandDyeworksEntries(items);
    const originals = entries.filter((e) => e.kind === 'original');
    const colors = entries.filter((e) => e.kind === 'color');

    expect(originals.map((e) => e.item_id).sort()).toEqual([52790, 57627]);
    expect(colors.length).toBe(6);
    expect(colors[0]).toEqual({
      item_id: 70688,
      name: 'Dyeworks Green: Elegant Mutant Cape',
      image: 'https://images.neopets.com/items/mall_cape_mutantyellow.gif',
      kind: 'color',
    });
  });
});

describe('parseDyeworksConfig', () => {
  test('stops at the closing brace of the config object', () => {
    const json = extractDyeworksConfigJson(
      '<script>window.dyeworksConfig = {"categories":[],"x":"} {"};\nvar other = {};</script>'
    );
    expect(json).toBe('{"categories":[],"x":"} {"}');
    expect(parseDyeworksConfig(json).categories).toEqual([]);
  });

  test('rejects configs without a categories array', () => {
    expect(() => parseDyeworksConfig('{"categories":{}}')).toThrow(/not an array/);
    expect(() => parseDyeworksConfig('[1, 2]')).toThrow(/not an object/);
  });
});

describe('diffDyeworksListMembership', () => {
  test('adds new iids and removes missing ones', () => {
    const { toAdd, toRemove } = diffDyeworksListMembership([1, 2, 3], [2, 4]);
    expect(toAdd.sort()).toEqual([1, 3]);
    expect(toRemove).toEqual([4]);
  });

  test('no-ops when sets match', () => {
    const { toAdd, toRemove } = diffDyeworksListMembership([1, 2], [1, 2]);
    expect(toAdd).toEqual([]);
    expect(toRemove).toEqual([]);
  });
});

describe('imageIdFromUrl', () => {
  test('extracts gif basename', () => {
    expect(imageIdFromUrl('https://images.neopets.com/items/mall_mutant_cape.gif')).toBe(
      'mall_mutant_cape'
    );
  });
});
