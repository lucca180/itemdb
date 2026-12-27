import { describe, expect, test } from 'vitest';
import {
  findSimilarLabel,
  formatOfficialLabels,
  getOfficialBadge,
  hasOfficialName,
  isNcOfficialList,
  isRetiredPool,
  officialNamesOf,
} from '@utils/list/officialTaxonomy';

const list = (officialCategory: string | null, ...officialTag: string[]) => ({
  officialCategory,
  officialTag,
});

describe('official names', () => {
  test('are the category and then the labels, without repeating it', () => {
    expect(officialNamesOf(list('Dailies', 'dailies', 'Places'))).toEqual(['Dailies', 'Places']);
    expect(officialNamesOf(list(null, 'Stamps'))).toEqual(['Stamps']);
    expect(officialNamesOf(list(null))).toEqual([]);
  });

  test('match whole names in any casing', () => {
    expect(hasOfficialName(list('NC Mall'), 'nc mall')).toBe(true);
    expect(hasOfficialName(list('Events', 'NC Event'), 'Stamps', 'nc event')).toBe(true);
    expect(hasOfficialName(list('Events'), 'Event')).toBe(false);
    expect(hasOfficialName(list('Events'))).toBe(false);
  });

  test('tell NC lists and retired pools', () => {
    expect(isNcOfficialList(list('Events', 'NC Event'))).toBe(true);
    expect(isNcOfficialList(list('Events'))).toBe(false);
    expect(isRetiredPool(list('Quests', 'Retired Pools'))).toBe(true);
    expect(isRetiredPool(list(null, 'Retired'))).toBe(true);
  });
});

describe('getOfficialBadge', () => {
  test('prefers the NC formats, then the category', () => {
    expect(getOfficialBadge(list('NC Mall', 'NC Event', 'Wonderclaw'))).toBe('Wonderclaw');
    expect(getOfficialBadge(list('Events', 'Altador Cup', 'NC Event'))).toBe('NC Event');
    expect(getOfficialBadge(list('Events', 'Altador Cup'))).toBe('Events');
    expect(getOfficialBadge(list(null, 'Contests'))).toBe('Contests');
    expect(getOfficialBadge(list(null))).toBeNull();
  });
});

describe('formatOfficialLabels', () => {
  test('trims, drops repeats and the category, and is null when empty', () => {
    expect(formatOfficialLabels(' Quest  Log ,quest log,,Dailies', 'Quests')).toBe(
      'Quest Log,Dailies'
    );
    expect(formatOfficialLabels(['Stamps', 'Collections'], 'Collections')).toBe('Stamps');
    expect(formatOfficialLabels(' , ', 'Events')).toBeNull();
    expect(formatOfficialLabels(undefined)).toBeNull();
  });
});

describe('findSimilarLabel', () => {
  const known = ['Altador Cup', 'Treasure Maps', 'Trick-or-Treat', 'NC Event'];

  test('finds typos, plurals, punctuation and years', () => {
    expect(findSimilarLabel('Altador Cup 2027', known)).toBe('Altador Cup');
    expect(findSimilarLabel('treasure map', known)).toBe('Treasure Maps');
    expect(findSimilarLabel('Trick or Treat', known)).toBe('Trick-or-Treat');
    expect(findSimilarLabel('Altadr Cup', known)).toBe('Altador Cup');
  });

  test('leaves really new labels alone', () => {
    expect(findSimilarLabel('Daily Dare', known)).toBeNull();
    expect(findSimilarLabel('NC', known)).toBeNull();
  });
});
