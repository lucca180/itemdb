import type { ItemV2For, ListItemInfo, SearchFilters } from '@types';
import { getFiltersDiff } from '@utils/parseFilters';
import { sortListItemsV2 } from '@utils/item/v2';
import type { ListQuickFilterCounts, ListQuickFilterPreset } from '@utils/list/listQuickFilters';

export type ExtendedListItemInfo = ListItemInfo & { hasChanged?: boolean };

export type ListSortInfo = { sortBy: string; sortDir: string };

export type MergeListItemsOptions = {
  /** Generation captured when the async request started — stale responses are ignored. */
  mergeGeneration?: number;
  /** True when data arrives from the Suspense slot (not the client action path). */
  fromSuspense?: boolean;
  /** Use list metadata sort (e.g. after refresh); omit to keep the user's current sort. */
  sortFromList?: ListSortInfo;
};

export type ListQtyCount = {
  totalQty: number;
  hidden: number;
  visible: number;
  visibleQty: number;
};

/** Server-side filters are active (search filters modal), not client-only name search. */
export function hasServerFilters(filters: SearchFilters): boolean {
  return Object.keys(getFiltersDiff(filters)).length > 0;
}

/** Client-side name search applied on top of the loaded item rows. */
export function filterItemInfoIdsBySearch(
  itemInfoIds: number[],
  itemInfo: Record<number, ListItemInfo>,
  items: Record<string, ItemV2For<'card'>>,
  searchQuery: string
): number[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  if (!normalizedQuery) return itemInfoIds;

  return itemInfoIds.filter((id) =>
    items[itemInfo[id]?.item_iid]?.name.toLowerCase().includes(normalizedQuery)
  );
}

/** Every row of the current view is selected, whatever else is selected outside of it. */
export function isWholeViewSelected(selectedIds: number[], viewIds: number[]): boolean {
  if (!viewIds.length || selectedIds.length < viewIds.length) return false;

  const selected = new Set(selectedIds);
  return viewIds.every((id) => selected.has(id));
}

/**
 * "Select all" over the current view. Rows selected under another search or filter stay selected:
 * people filter and select as they go, then act on everything at once.
 */
export function setViewSelection(
  selectedIds: number[],
  viewIds: number[],
  checkAll: boolean
): number[] {
  if (checkAll) return [...new Set([...selectedIds, ...viewIds])];

  const view = new Set(viewIds);
  return selectedIds.filter((id) => !view.has(id));
}

/** The current view shows nothing, but the opposite side of the "only hidden" switch might. */
export type OnlyHiddenEmptyState = { showing: 'visible' | 'hidden'; otherCount: number };

/**
 * Counts are of the rows left after filters and search, before the switch applies.
 * Edit mode lists hidden rows too, so without the switch it never reads as empty.
 */
export function getOnlyHiddenEmptyState(params: {
  hidden: number;
  visible: number;
  onlyHidden: boolean;
  isEdit: boolean;
  isLoading: boolean;
}): OnlyHiddenEmptyState | null {
  const { hidden, visible, onlyHidden, isEdit, isLoading } = params;
  if (isLoading) return null;

  if (onlyHidden) return hidden === 0 ? { showing: 'hidden', otherCount: visible } : null;
  if (isEdit) return null;

  return visible === 0 && hidden > 0 ? { showing: 'visible', otherCount: hidden } : null;
}

export function buildListSortTypes(isStampList: boolean) {
  return {
    name: 'name',
    price: 'price',
    rarity: 'rarity',
    color: 'color',
    custom: isStampList ? 'album-order' : 'custom',
    addedAt: 'added-at',
    faerieFest: 'recycling-points',
    item_id: 'item-id',
    quantity: 'quantity',
    price_qty: 'price-quantity',
  };
}

export type ListViewParams = {
  /** Rows left after the server filters and the name search */
  matchingIds: number[];
  itemInfo: Record<number, ListItemInfo>;
  /** "Only hidden" view, for owners and admins (the only ones who load hidden rows) */
  onlyHidden: boolean;
  isEdit: boolean;
  /** Presets the list offers: only these are counted */
  quickPresets: readonly ListQuickFilterPreset[];
  quickFilterSets: Record<ListQuickFilterPreset, ReadonlySet<number>>;
  activeQuickPreset: ListQuickFilterPreset | null;
  /** Items of the selected context */
  activeContextIids: ReadonlySet<number> | null;
  /** Context ids of each item, or null when their counts aren't needed */
  contextIdsByIid: ReadonlyMap<number, number[]> | null;
};

export type ListView = {
  /** Every row of the view; edit mode and bulk selection use hidden ones too */
  ids: number[];
  mainIds: number[];
  highlightIds: number[];
  qtyCount: ListQtyCount;
  /** Rows matching every filter, before the "only hidden" switch applies */
  matching: { hidden: number; visible: number };
  /** On-screen rows per preset, before the quick and context filters */
  quickCounts: ListQuickFilterCounts;
  /** On-screen rows after the quick filter, before the context one */
  visibleCount: number;
  /** Same rows as `visibleCount`, per context */
  contextCounts: Map<number, number>;
};

/**
 * Applies the page's client filters and counts everything the toolbar shows, in one pass: it runs
 * on every search change, over lists with tens of thousands of rows.
 */
export function computeListView(params: ListViewParams): ListView {
  const { matchingIds, itemInfo, onlyHidden, isEdit, quickPresets, quickFilterSets } = params;
  const { activeQuickPreset, activeContextIids, contextIdsByIid } = params;
  const activeQuickIids = activeQuickPreset ? quickFilterSets[activeQuickPreset] : null;

  const view: ListView = {
    ids: [],
    mainIds: [],
    highlightIds: [],
    qtyCount: { totalQty: 0, hidden: 0, visible: 0, visibleQty: 0 },
    matching: { hidden: 0, visible: 0 },
    quickCounts: { total: 0, gourmet: 0, album: 0, book: 0, booktastic: 0 },
    visibleCount: 0,
    contextCounts: new Map(),
  };
  const { qtyCount, matching, quickCounts, contextCounts } = view;

  for (const id of matchingIds) {
    const info = itemInfo[id];
    if (!info) continue;

    const iid = info.item_iid;
    const isHidden = !!info.isHidden;
    // the switch shows only hidden rows; without it they stay off screen
    const isOnScreen = isHidden === onlyHidden;

    if (isOnScreen) {
      quickCounts.total++;
      for (const preset of quickPresets) {
        if (quickFilterSets[preset].has(iid)) quickCounts[preset]++;
      }
    }

    if (activeQuickIids && !activeQuickIids.has(iid)) continue;

    if (isOnScreen) {
      view.visibleCount++;
      const contextIds = contextIdsByIid?.get(iid);
      if (contextIds) {
        for (const contextId of contextIds) {
          contextCounts.set(contextId, (contextCounts.get(contextId) ?? 0) + 1);
        }
      }
    }

    if (activeContextIids && !activeContextIids.has(iid)) continue;

    if (isHidden) matching.hidden++;
    else matching.visible++;

    if (onlyHidden && !isHidden) continue;

    view.ids.push(id);

    const amount = info.amount ?? 1;
    qtyCount.totalQty += amount;
    if (isHidden) {
      qtyCount.hidden++;
    } else {
      qtyCount.visible++;
      qtyCount.visibleQty += amount;
    }

    if (!info.isHighlight) view.mainIds.push(id);
    else if (isOnScreen || isEdit) view.highlightIds.push(id);
  }

  return view;
}

/** Returns false when a merge should be dropped (stale generation or active server filters + Suspense). */
export function shouldMergeListItems(
  options: MergeListItemsOptions | undefined,
  currentGeneration: number,
  skipSuspenseMerge: boolean
): boolean {
  if (options?.mergeGeneration !== undefined && currentGeneration !== options.mergeGeneration) {
    return false;
  }
  if (options?.fromSuspense && skipSuspenseMerge) {
    return false;
  }
  return true;
}

/** Re-sort visible rows client-side without persisting to the server. */
export function sortItemInfoIds(
  itemInfo: Record<number, ListItemInfo>,
  sortBy: string,
  sortDir: string,
  items: Record<string, ItemV2For<'card'>>
): number[] {
  return Object.values(itemInfo)
    .sort((a, b) => sortListItemsV2(a, b, sortBy, sortDir, items))
    .map((item) => item.internal_id);
}

export type DragSortResult = {
  itemInfoIds: number[];
  itemInfo: Record<number, ExtendedListItemInfo>;
  hasChanges: boolean;
};

/** Apply a drag-and-drop reorder for non-highlight items in custom sort mode. */
export function applyDragSortOrder(
  itemInfoIds: number[],
  itemInfo: Record<number, ExtendedListItemInfo>,
  newOrder: number[]
): DragSortResult | null {
  const highlights = itemInfoIds.filter((id) => itemInfo[id].isHighlight);
  const currentOrder = itemInfoIds.filter((id) => !itemInfo[id].isHighlight);

  if (
    currentOrder.length === newOrder.length &&
    currentOrder.every((id, index) => id === newOrder[index])
  ) {
    return null;
  }

  const newInfo = { ...itemInfo };
  let changed = false;

  for (let i = 0; i < newOrder.length; i++) {
    if (newInfo[newOrder[i]].order === i) continue;
    newInfo[newOrder[i]] = {
      ...newInfo[newOrder[i]],
      order: i,
      hasChanged: true,
    };
    changed = true;
  }

  return {
    itemInfoIds: [...newOrder, ...highlights],
    itemInfo: newInfo,
    hasChanges: changed,
  };
}
