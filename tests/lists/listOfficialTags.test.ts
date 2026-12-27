import { describe, expect, test } from 'vitest';
import { hasAnyOfficialTag, parseOfficialTagQuery } from '@services/list/listMappers';

describe('parseOfficialTagQuery', () => {
  test('splits, trims and lowercases comma-separated tags', () => {
    expect(parseOfficialTagQuery('Festival of Fears, Trick-or-Treat,NC Event')).toEqual([
      'festival of fears',
      'trick-or-treat',
      'nc event',
    ]);
  });

  test('ignores empty entries', () => {
    expect(parseOfficialTagQuery(' , Stamps ,')).toEqual(['stamps']);
    expect(parseOfficialTagQuery('')).toEqual([]);
  });
});

describe('hasAnyOfficialTag', () => {
  const tags = parseOfficialTagQuery('festival of fears, trick-or-treat');

  const list = (officialCategory: string | null, ...officialTag: string[]) => ({
    officialCategory,
    officialTag,
  });

  test('matches any of the labels, ignoring case', () => {
    expect(hasAnyOfficialTag(list(null, 'NC Event', 'Festival of Fears'), tags)).toBe(true);
    expect(hasAnyOfficialTag(list('Events', 'Trick-or-Treat'), tags)).toBe(true);
  });

  test('matches the category too', () => {
    expect(hasAnyOfficialTag(list('NC Mall'), parseOfficialTagQuery('nc mall'))).toBe(true);
    expect(hasAnyOfficialTag(list('Events'), parseOfficialTagQuery('nc mall'))).toBe(false);
  });

  test('needs an exact name, not a substring', () => {
    expect(hasAnyOfficialTag(list(null, 'Festival of Fears 2026'), tags)).toBe(false);
    expect(hasAnyOfficialTag(list(null), tags)).toBe(false);
  });

  test('uncategorized matches lists with neither category nor labels', () => {
    const withUncategorized = parseOfficialTagQuery('uncategorized, stamps');

    expect(hasAnyOfficialTag(list(null), withUncategorized)).toBe(true);
    expect(hasAnyOfficialTag(list(null, 'Stamps'), withUncategorized)).toBe(true);
    expect(hasAnyOfficialTag(list(null, 'Dailies'), withUncategorized)).toBe(false);
    expect(hasAnyOfficialTag(list('Dailies'), withUncategorized)).toBe(false);
  });
});
