import { describe, expect, it } from 'vitest';
import {
  applyDragSortOrder,
  computeListView,
  filterItemInfoIdsBySearch,
  getOnlyHiddenEmptyState,
  hasServerFilters,
  isWholeViewSelected,
  setViewSelection,
  shouldMergeListItems,
  type ListViewParams,
} from '@app/[locale]/lists/[username]/[list_id]/listPageStateHelpers';
import { defaultFilters } from '@utils/parseFilters';
import type { ItemV2For, ListItemInfo } from '@types';

const itemInfoRow = (
  id: number,
  item_iid: number,
  overrides: Partial<ListItemInfo> = {}
): ListItemInfo =>
  ({
    internal_id: id,
    item_iid,
    amount: 1,
    isHidden: false,
    isHighlight: false,
    order: id,
    ...overrides,
  }) as ListItemInfo;

describe('listPageStateHelpers', () => {
  describe('computeListView', () => {
    const itemInfo = {
      1: itemInfoRow(1, 10, { amount: 2 }),
      2: itemInfoRow(2, 20, { isHidden: true }),
      3: itemInfoRow(3, 30, { isHighlight: true }),
      4: itemInfoRow(4, 40, { isHidden: true, isHighlight: true, amount: 3 }),
    };
    const base: ListViewParams = {
      matchingIds: [4, 3, 2, 1],
      itemInfo,
      onlyHidden: false,
      isEdit: false,
      quickPresets: ['album', 'book'],
      quickFilterSets: {
        gourmet: new Set(),
        album: new Set([10, 20]),
        book: new Set([30]),
        booktastic: new Set(),
      },
      activeQuickPreset: null,
      activeContextIids: null,
      contextIdsByIid: null,
    };

    it('splits the rows and counts only the ones on screen', () => {
      const view = computeListView(base);

      expect(view.ids).toEqual([4, 3, 2, 1]);
      expect(view.mainIds).toEqual([2, 1]);
      expect(view.highlightIds).toEqual([3]);
      expect(view.qtyCount).toEqual({ totalQty: 7, hidden: 2, visible: 2, visibleQty: 3 });
      expect(view.matching).toEqual({ hidden: 2, visible: 2 });
      expect(view.quickCounts).toMatchObject({ total: 2, album: 1, book: 1 });
      expect(view.visibleCount).toBe(2);
    });

    it('lists hidden highlights in edit mode', () => {
      expect(computeListView({ ...base, isEdit: true }).highlightIds).toEqual([4, 3]);
    });

    it('keeps only hidden rows, in the given order, when the switch is on', () => {
      const view = computeListView({ ...base, onlyHidden: true });

      expect(view.ids).toEqual([4, 2]);
      expect(view.highlightIds).toEqual([4]);
      expect(view.quickCounts).toMatchObject({ total: 2, album: 1, book: 0 });
      // both sides still count, to tell what the switch hides
      expect(view.matching).toEqual({ hidden: 2, visible: 2 });
    });

    it('applies the quick filter without changing the other presets counts', () => {
      const view = computeListView({ ...base, activeQuickPreset: 'album' });

      expect(view.ids).toEqual([2, 1]);
      expect(view.visibleCount).toBe(1);
      expect(view.quickCounts).toMatchObject({ total: 2, album: 1, book: 1 });
    });

    it('counts contexts after the quick filter and before the context one', () => {
      const view = computeListView({
        ...base,
        activeContextIids: new Set([10]),
        contextIdsByIid: new Map([
          [10, [1, 2]],
          [20, [1]],
          [30, [2]],
        ]),
      });

      expect(view.ids).toEqual([1]);
      expect(view.visibleCount).toBe(2);
      expect([...view.contextCounts].sort()).toEqual([
        [1, 1],
        [2, 2],
      ]);
    });
  });

  describe('view selection', () => {
    it('is whole only when every row of the view is selected, not when the counts match', () => {
      expect(isWholeViewSelected([1, 2], [3, 4])).toBe(false);
      expect(isWholeViewSelected([1, 2, 3], [2, 3])).toBe(true);
      expect(isWholeViewSelected([1], [])).toBe(false);
    });

    it('adds and removes the view without touching the rest of the selection', () => {
      expect(setViewSelection([1, 2], [2, 3], true)).toEqual([1, 2, 3]);
      expect(setViewSelection([1, 2, 3], [2, 3], false)).toEqual([1]);
    });
  });

  describe('getOnlyHiddenEmptyState', () => {
    const base = { hidden: 0, visible: 0, onlyHidden: false, isEdit: false, isLoading: false };

    it('points to the hidden rows when none of the matches is visible', () => {
      expect(getOnlyHiddenEmptyState({ ...base, hidden: 2 })).toEqual({
        showing: 'visible',
        otherCount: 2,
      });
    });

    it('points to the visible rows when the switch finds nothing hidden', () => {
      expect(getOnlyHiddenEmptyState({ ...base, visible: 1, onlyHidden: true })).toEqual({
        showing: 'hidden',
        otherCount: 1,
      });
    });

    it('still explains the empty switch view when nothing matches at all', () => {
      expect(getOnlyHiddenEmptyState({ ...base, onlyHidden: true })).toEqual({
        showing: 'hidden',
        otherCount: 0,
      });
    });

    it('stays out of the way when the view has rows or nothing matches', () => {
      expect(getOnlyHiddenEmptyState({ ...base, hidden: 1, visible: 1 })).toBeNull();
      expect(getOnlyHiddenEmptyState({ ...base, hidden: 1, onlyHidden: true })).toBeNull();
      expect(getOnlyHiddenEmptyState(base)).toBeNull();
    });

    it('ignores loads and edit mode, which lists hidden rows', () => {
      expect(getOnlyHiddenEmptyState({ ...base, hidden: 1, isLoading: true })).toBeNull();
      expect(getOnlyHiddenEmptyState({ ...base, hidden: 1, isEdit: true })).toBeNull();
    });
  });

  it('detects active server filters', () => {
    expect(hasServerFilters(defaultFilters)).toBe(false);
    expect(hasServerFilters({ ...defaultFilters, rarity: ['rare'] })).toBe(true);
  });

  it('filters item ids by client search query', () => {
    const itemInfo = {
      1: itemInfoRow(1, 100, {}),
      2: itemInfoRow(2, 200, {}),
    };
    const items = {
      '100': { internal_id: 100, name: 'Apple' },
      '200': { internal_id: 200, name: 'Banana' },
    } as unknown as Record<string, ItemV2For<'card'>>;

    expect(filterItemInfoIdsBySearch([1, 2], itemInfo, items, 'app')).toEqual([1]);
  });

  it('blocks stale suspense merges when server filters are active', () => {
    expect(shouldMergeListItems({ mergeGeneration: 0, fromSuspense: true }, 0, true)).toBe(false);
    expect(shouldMergeListItems({ mergeGeneration: 0, fromSuspense: true }, 1, false)).toBe(false);
    expect(shouldMergeListItems({ mergeGeneration: 0, fromSuspense: true }, 0, false)).toBe(true);
  });

  it('returns null when drag sort order is unchanged', () => {
    const itemInfo = {
      1: itemInfoRow(1, 100),
      2: itemInfoRow(2, 200),
    };

    expect(applyDragSortOrder([1, 2], itemInfo, [1, 2])).toBeNull();
  });
});
