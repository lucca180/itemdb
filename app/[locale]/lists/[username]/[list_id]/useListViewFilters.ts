'use client';

import { useCallback, useMemo, useState } from 'react';
import type { ListContext, SearchFilters } from '@types';
import { useAuth } from '@utils/auth';
import { contextGroupsItems, contextShowsBadge } from '@utils/list/listContexts';
import { canEditListInfo } from '@utils/list/listPermissions';
import {
  applyQuickFilterPreset,
  detectActiveQuickFilterPreset,
  getQuickFilterCountsFromData,
  getVisibleQuickFilterPresets,
  removeQuickFilterPreset,
  type ListQuickFilterData,
  type ListQuickFilterPreset,
} from '@utils/list/listQuickFilters';
import { countActiveFilters, defaultFilters, getChangedFilterKeys } from '@utils/parseFilters';
import { useTrackListContext } from '@components/UserLists/Contexts/ListContextPopover';
import {
  computeListView,
  getOnlyHiddenEmptyState,
  isWholeViewSelected,
} from './listPageStateHelpers';
import type { ListPageState } from './useListPageState';

type UseListViewFiltersParams = {
  state: ListPageState;
  initialContexts: ListContext[];
  /** The list's saved default; visitors can still switch it on the page */
  groupByContextDefault: boolean;
  quickFilterData: ListQuickFilterData | null;
};

export type ListViewFilters = ReturnType<typeof useListViewFilters>;

/**
 * The filters that run in the browser over the rows of `useListPageState`: quick filters and
 * contexts, plus what is left on screen after them.
 */
export function useListViewFilters({
  state,
  initialContexts,
  groupByContextDefault,
  quickFilterData,
}: UseListViewFiltersParams) {
  // Only single values from `state`: the object itself is new on every render
  const { list, isEdit, isLoading, itemInfo, itemSelect, onlyHidden, filters } = state;
  const { hasListViewFilter, isServerFiltered, matchingItemInfoIds, needsFullLoad } = state;
  const { applyFilters, enableGroupByContextDefault, handleSearch, setLockSort } = state;
  const listId = list.internal_id;

  const { user } = useAuth();
  const trackContext = useTrackListContext();

  const [contexts, setContexts] = useState(initialContexts);
  const [isGrouped, setIsGrouped] = useState(groupByContextDefault);
  const [selectedContextId, setSelectedContextId] = useState<number | null>(null);
  const [activePreset, setActivePreset] = useState<ListQuickFilterPreset | null>(null);
  // undefined = closed, null = open without a focused context
  const [contextsModalFocus, setContextsModalFocus] = useState<number | null | undefined>();
  const [isContextsEditorOpen, setIsContextsEditorOpen] = useState(false);

  // --- Contexts ---

  // contexts (labels) are list content, like the highlight: admins on official lists, owners on
  // theirs. Search-backed dynamic lists have no ListItems rows to attach labels to.
  const canManageContexts =
    list.dynamicType !== 'search' &&
    canEditListInfo({ official: list.official, ownerId: list.owner.id }, user);
  // badge-only contexts don't group, so the switch needs at least one that does
  const hasGroups = contexts.some(contextGroupsItems);
  const showGroups = isGrouped && !isEdit && hasGroups;
  const filterableContexts = useMemo(() => contexts.filter(contextShowsBadge), [contexts]);
  const showFilterBar = !showGroups && !isEdit && filterableContexts.length > 0;
  const activeContext =
    showFilterBar && selectedContextId !== null
      ? (filterableContexts.find((ctx) => ctx.internal_id === selectedContextId) ?? null)
      : null;
  const activeContextIids = useMemo(
    () => (activeContext ? new Set(activeContext.itemIids) : null),
    [activeContext]
  );

  const countsContexts = hasListViewFilter || activePreset !== null;
  const contextIdsByIid = useMemo(() => {
    // without a filter every context counts its own items
    if (!countsContexts || !filterableContexts.length) return null;

    const byIid = new Map<number, number[]>();
    for (const ctx of filterableContexts) {
      for (const iid of ctx.itemIids) {
        const contextIds = byIid.get(iid);
        if (contextIds) contextIds.push(ctx.internal_id);
        else byIid.set(iid, [ctx.internal_id]);
      }
    }
    return byIid;
  }, [countsContexts, filterableContexts]);

  // --- Quick filters ---

  const listPresetCounts = useMemo(
    () => getQuickFilterCountsFromData(quickFilterData),
    [quickFilterData]
  );
  const presets = useMemo(() => getVisibleQuickFilterPresets(listPresetCounts), [listPresetCounts]);
  const quickFilterSets = useMemo(
    () => ({
      gourmet: new Set(quickFilterData?.items.gourmet ?? []),
      album: new Set(quickFilterData?.items.album ?? []),
      book: new Set(quickFilterData?.items.book ?? []),
      booktastic: new Set(quickFilterData?.items.booktastic ?? []),
    }),
    [quickFilterData]
  );

  // --- Rows on screen ---

  // Keep every row filter and count in this one pass: it runs on each search change
  const view = useMemo(
    () =>
      computeListView({
        matchingIds: matchingItemInfoIds,
        itemInfo,
        onlyHidden,
        isEdit,
        quickPresets: presets,
        quickFilterSets,
        activeQuickPreset: activePreset,
        activeContextIids,
        contextIdsByIid,
      }),
    [
      activeContextIids,
      activePreset,
      contextIdsByIid,
      isEdit,
      itemInfo,
      matchingItemInfoIds,
      onlyHidden,
      presets,
      quickFilterSets,
    ]
  );

  // Until a tiered full load ends, only part of the rows is here: use the DB count
  const qtyCount =
    isLoading && needsFullLoad && !isServerFiltered
      ? { ...view.qtyCount, visible: list.itemCount ?? 0 }
      : view.qtyCount;
  const isLoadingAllRows = isLoading && !hasListViewFilter;

  const contextCountsById = useMemo(
    () =>
      new Map(
        filterableContexts.map((ctx) => [
          ctx.internal_id,
          contextIdsByIid && !isLoading
            ? (view.contextCounts.get(ctx.internal_id) ?? 0)
            : ctx.itemIids.length,
        ])
      ),
    [contextIdsByIid, filterableContexts, isLoading, view.contextCounts]
  );

  const isWholeSelected = useMemo(
    () => isWholeViewSelected(itemSelect, view.ids),
    [itemSelect, view.ids]
  );

  const hasClientFilter = activeContext !== null || activePreset !== null;
  const hasMatchingRows = view.matching.hidden + view.matching.visible > 0;
  const onlyHiddenEmptyState =
    hasClientFilter && !hasMatchingRows
      ? null
      : getOnlyHiddenEmptyState({ ...view.matching, onlyHidden, isEdit, isLoading });

  // --- Server filters (modal) ---

  // The modal edits quick and server filters together, so it opens with the active preset merged in
  const modalFilters = useMemo(
    () => (activePreset ? applyQuickFilterPreset(filters, activePreset) : filters),
    [activePreset, filters]
  );
  const serverFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  // --- Actions ---

  const selectPreset = (preset: ListQuickFilterPreset | null) => {
    setActivePreset(preset);
    if (preset !== null) setLockSort(true);
  };

  const selectContext = useCallback(
    (nextId: number | null) => {
      trackContext('list-context-filter', {
        label: nextId === null ? 'all' : 'context',
        list: listId,
      });
      setSelectedContextId(nextId);
    },
    [listId, trackContext]
  );

  const clearClientFilters = () => {
    setActivePreset(null);
    setSelectedContextId(null);
  };

  const resetAll = () => {
    clearClientFilters();
    handleSearch('');
    if (isServerFiltered) void applyFilters(defaultFilters);
  };

  const applyModalFilters = (nextFilters: SearchFilters) => {
    // A preset this list has goes back to the toolbar; anything else stays a server filter
    const detected = detectActiveQuickFilterPreset(nextFilters);
    const preset = detected && presets.includes(detected) ? detected : null;
    const serverFilters = preset ? removeQuickFilterPreset(nextFilters, preset) : nextFilters;

    selectPreset(preset);
    if (getChangedFilterKeys(serverFilters, filters).length > 0) void applyFilters(serverFilters);
  };

  const resetModalFilters = () => {
    setActivePreset(null);
    if (isServerFiltered) void applyFilters(defaultFilters);
  };

  const toggleGroups = (checked: boolean) => {
    trackContext('list-context-group-by', {
      label: checked ? 'on' : 'off',
      default: groupByContextDefault ? 'on' : 'off',
      list: listId,
    });
    setIsGrouped(checked);
    if (checked) setSelectedContextId(null);
  };

  // The editor saved "group by context" as the list's default
  const handleGroupsEnabled = () => {
    setIsGrouped(true);
    setSelectedContextId(null);
    enableGroupByContextDefault();
  };

  // No `trackLabel` when the caller already tracked the click (the chip popover's "see all")
  const openContextsModal = (focusId: number | null, trackLabel?: 'button' | 'more-chip') => {
    if (trackLabel) trackContext('list-contexts-modal', { label: trackLabel, list: listId });
    setContextsModalFocus(focusId);
  };

  return {
    rows: {
      ids: view.ids,
      mainIds: view.mainIds,
      // grouping by context replaces the highlight section: highlighted items go to their groups
      highlightIds: showGroups ? [] : view.highlightIds,
      qtyCount,
      isWholeSelected,
      onlyHiddenEmptyState,
      /** A quick or context filter left nothing, not even hidden rows */
      isEmptyByFilter: hasClientFilter && !isLoading && !hasMatchingRows,
    },
    quickFilters: {
      presets,
      active: activePreset,
      /** On-screen rows per preset */
      counts: isLoadingAllRows ? listPresetCounts : view.quickCounts,
      /** Rows per preset in the whole list */
      listCounts: listPresetCounts,
      select: selectPreset,
    },
    contextView: {
      contexts,
      setContexts,
      canManage: canManageContexts,
      filterable: filterableContexts,
      countsById: contextCountsById,
      totalCount: isLoadingAllRows && !activePreset ? qtyCount.visible : view.visibleCount,
      activeId: activeContext?.internal_id ?? null,
      select: selectContext,
      showFilterBar,
      hasGroups,
      isGrouped,
      showGroups,
      toggleGroups,
      handleGroupsEnabled,
      modalFocus: contextsModalFocus,
      openModal: openContextsModal,
      closeModal: () => setContextsModalFocus(undefined),
      isEditorOpen: isContextsEditorOpen,
      openEditor: () => setIsContextsEditorOpen(true),
      closeEditor: () => setIsContextsEditorOpen(false),
    },
    serverFilters: {
      count: serverFilterCount,
      modalFilters,
      apply: applyModalFilters,
      reset: resetModalFilters,
    },
    /** Any filter, search or switch is narrowing the rows */
    isFiltered: hasListViewFilter || hasClientFilter,
    clearClientFilters,
    resetAll,
  };
}
