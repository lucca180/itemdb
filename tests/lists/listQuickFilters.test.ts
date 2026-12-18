import { describe, expect, it } from 'vitest';
import { defaultFilters } from '@utils/parseFilters';
import {
  applyQuickFilterPreset,
  detectActiveQuickFilterPreset,
  getQuickFilterCountsFromData,
  getVisibleQuickFilterPresets,
  pruneListQuickFilterData,
  removeQuickFilterPreset,
} from '@utils/list/listQuickFilters';

describe('listQuickFilters', () => {
  describe('applyQuickFilterPreset & detectActiveQuickFilterPreset', () => {
    it('applies and detects gourmet (canEat + r90–r100)', () => {
      const next = applyQuickFilterPreset(defaultFilters, 'gourmet');
      expect(next.type).toEqual(['canEat']);
      expect(next.rarity).toEqual(['90', '100']);
      expect(detectActiveQuickFilterPreset(next)).toBe('gourmet');
    });

    it('applies and detects album (collectible)', () => {
      const next = applyQuickFilterPreset(defaultFilters, 'album');
      expect(next.type).toEqual(['collectible']);
      expect(detectActiveQuickFilterPreset(next)).toBe('album');
    });

    it('applies and detects readable books (canRead)', () => {
      const next = applyQuickFilterPreset(defaultFilters, 'book');
      expect(next.type).toEqual(['canRead']);
      expect(detectActiveQuickFilterPreset(next)).toBe('book');
    });

    it('applies and detects booktastic (canRead + Booktastic Book category)', () => {
      const next = applyQuickFilterPreset(defaultFilters, 'booktastic');
      expect(next.type).toEqual(['canRead']);
      expect(next.category).toEqual(['Booktastic Book']);
      expect(detectActiveQuickFilterPreset(next)).toBe('booktastic');
    });

    it('replaces the previous quick preset cleanly while keeping unrelated filters', () => {
      const base = {
        ...defaultFilters,
        price: ['1000', '50000'],
        status: ['active'],
        type: ['np'],
      };

      const gourmet = applyQuickFilterPreset(base, 'gourmet');
      expect(gourmet.type).toEqual(['np', 'canEat']);
      expect(gourmet.rarity).toEqual(['90', '100']);
      expect(gourmet.price).toEqual(['1000', '50000']);

      const switchedToBook = applyQuickFilterPreset(gourmet, 'book');
      expect(switchedToBook.type).toEqual(['np', 'canRead']);
      expect(switchedToBook.rarity).toEqual(['', '']);
      expect(switchedToBook.price).toEqual(['1000', '50000']);
      expect(switchedToBook.status).toEqual(['active']);
      expect(detectActiveQuickFilterPreset(switchedToBook)).toBe('book');
    });

    it('clears the active preset when null is passed without touching custom rarity', () => {
      const withCustomRarity = {
        ...defaultFilters,
        type: ['collectible'],
        rarity: ['80', '95'],
      };

      const cleared = applyQuickFilterPreset(withCustomRarity, null);
      expect(cleared.type).toEqual([]);
      expect(cleared.rarity).toEqual(['80', '95']);
      expect(detectActiveQuickFilterPreset(cleared)).toBeNull();
    });

    it('keeps a 90-100 rarity that does not belong to the active preset', () => {
      const books = { ...defaultFilters, type: ['canRead'], rarity: ['90', '100'] };

      expect(applyQuickFilterPreset(books, 'album').rarity).toEqual(['90', '100']);
      expect(removeQuickFilterPreset(books, 'book')).toEqual({
        ...defaultFilters,
        rarity: ['90', '100'],
      });
    });

    it('removes each applied preset back to the original filters', () => {
      const base = { ...defaultFilters, type: ['np'], price: ['1000', ''] };

      for (const preset of ['gourmet', 'album', 'book', 'booktastic'] as const) {
        expect(removeQuickFilterPreset(applyQuickFilterPreset(base, preset), preset)).toEqual(base);
      }
    });

    it('reads canRead plus several categories as book, since categories are ORed', () => {
      const filters = {
        ...defaultFilters,
        type: ['canRead'],
        category: ['Book', 'Booktastic Book'],
      };

      expect(detectActiveQuickFilterPreset(filters)).toBe('book');
      expect(applyQuickFilterPreset(filters, 'booktastic').category).toEqual(['Booktastic Book']);
    });

    it('returns null when incompatible special types are combined', () => {
      const combined = {
        ...defaultFilters,
        type: ['canEat', 'canRead'],
        rarity: ['90', '100'],
      };
      expect(detectActiveQuickFilterPreset(combined)).toBeNull();
    });
  });

  describe('getVisibleQuickFilterPresets', () => {
    it('returns only non-zero, non-redundant presets', () => {
      expect(
        getVisibleQuickFilterPresets({
          total: 25,
          gourmet: 5,
          album: 4,
          book: 7,
          booktastic: 2,
        })
      ).toEqual(['gourmet', 'album', 'book', 'booktastic']);
    });

    it('hides presets matching 100% of the list', () => {
      expect(
        getVisibleQuickFilterPresets({
          total: 25,
          gourmet: 0,
          album: 25,
          book: 0,
          booktastic: 0,
        })
      ).toEqual([]);
    });

    it('omits book when every readable book is already booktastic', () => {
      expect(
        getVisibleQuickFilterPresets({
          total: 20,
          gourmet: 3,
          album: 0,
          book: 4,
          booktastic: 4,
        })
      ).toEqual(['gourmet', 'booktastic']);
    });

    it('returns empty for null or single-item lists', () => {
      expect(getVisibleQuickFilterPresets(null)).toEqual([]);
      expect(
        getVisibleQuickFilterPresets({
          total: 1,
          gourmet: 1,
          album: 0,
          book: 0,
          booktastic: 0,
        })
      ).toEqual([]);
    });
  });

  describe('pruneListQuickFilterData & getQuickFilterCountsFromData', () => {
    it('strips 100%-redundant buckets so homogeneous lists send zero IDs', () => {
      const pruned = pruneListQuickFilterData({
        total: 3,
        items: {
          gourmet: [],
          album: [10, 20, 30],
          book: [],
          booktastic: [],
        },
      });

      expect(pruned.items.album).toEqual([]);
      expect(getVisibleQuickFilterPresets(getQuickFilterCountsFromData(pruned))).toEqual([]);
    });

    it('drops book IDs when every readable book is booktastic while keeping other presets', () => {
      const pruned = pruneListQuickFilterData({
        total: 10,
        items: {
          gourmet: [1, 2],
          album: [3],
          book: [4, 5],
          booktastic: [4, 5],
        },
      });

      expect(pruned.items).toEqual({
        gourmet: [1, 2],
        album: [3],
        book: [],
        booktastic: [4, 5],
      });
    });
  });
});
