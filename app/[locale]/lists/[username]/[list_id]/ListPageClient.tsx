'use client';

import {
  Badge,
  Box,
  Flex,
  Heading,
  Text,
  Button,
  Center,
  Field,
  Switch,
  useDisclosure,
} from '@chakra-ui/react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  DynamicListSource,
  ListAvatar,
  ListContext,
  ListItemInfo,
  SearchFilters,
  UserList,
} from '@types';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import Color from 'color';
import { ItemActionModalProps } from '@components/Modal/ItemActionModal';
import { CreateListModalProps } from '@components/Modal/CreateListModal';
import dynamic from 'next/dynamic';
import ListHeader from '@components/UserLists/ListHeader';
import { OnlyHiddenEmptyState } from '@components/UserLists/OnlyHiddenEmptyState';
import { ListActionBar } from '@components/UserLists/ListActionBar';
import { dynamicListCan } from '@utils/utils';
import { isChecklist } from '@utils/list/dynamicListLabels';
import { sortListItemsV2 } from '@utils/item/v2';
import { useTranslations } from 'next-intl';
import { SearchFilterModalProps } from '@components/Search/SearchFiltersModal';
import { countActiveFilters, defaultFilters, getChangedFilterKeys } from '@utils/parseFilters';
import {
  applyQuickFilterPreset,
  detectActiveQuickFilterPreset,
  getQuickFilterCountsFromData,
  getVisibleQuickFilterPresets,
  removeQuickFilterPreset,
  type ListQuickFilterCounts,
  type ListQuickFilterData,
  type ListQuickFilterPreset,
} from '@utils/list/listQuickFilters';
import { AddListItemsModalProps } from '@components/Modal/AddListItemsModal';
import { SuggestListItemModalProps } from '@components/Modal/SuggestListItemModal';
import type { GoalCounterModalProps } from '@components/Modal/GoalCounterModal';
import type { GoalCounterInfoModalProps } from '@components/Modal/GoalCounterInfoModal';
import type { GoalCounterInfo } from '@utils/goalCounter/eligibility';
import { ItemList } from '@components/UserLists/ItemList';
import { useKeyboardShortcut } from '@utils/useKeyboardShortcut';
import { useAuth } from '@utils/auth';
import { canEditListInfo } from '@utils/list/listPermissions';
import { contextGroupsItems, contextShowsBadge } from '@utils/list/listContexts';
import { ListContextGroups } from '@components/UserLists/Contexts/ListContextGroups';
import { useTrackListContext } from '@components/UserLists/Contexts/ListContextPopover';
import type { ListContextsModalProps } from '@components/UserLists/Contexts/ListContextsModal';
import type { ListContextsEditorModalProps } from '@components/UserLists/Contexts/ListContextsEditorModal';
import type { ListItemsData, ListPageClientCore } from './listPage';
import {
  computeListQtyCount,
  getOnlyHiddenEmptyState,
  isWholeViewSelected,
} from './listPageStateHelpers';
import { useListPageState } from './useListPageState';
import { ListFullItemsMergeProvider } from './listPageSuspenseMerge';

// Modals and heavy UI are client-only to avoid SSR/hydration issues with drag-and-drop.
const CreateListModal = dynamic<CreateListModalProps>(
  () => import('@components/Modal/CreateListModal'),
  { ssr: false }
);
const ItemActionModal = dynamic<ItemActionModalProps>(
  () => import('@components/Modal/ItemActionModal'),
  { ssr: false }
);
const SearchFilterModal = dynamic<SearchFilterModalProps>(
  () => import('@components/Search/SearchFiltersModal'),
  { ssr: false }
);
const AddListItemsModal = dynamic<AddListItemsModalProps>(
  () => import('@components/Modal/AddListItemsModal'),
  { ssr: false }
);
const GoalCounterModal = dynamic<GoalCounterModalProps>(
  () => import('@components/Modal/GoalCounterModal'),
  { ssr: false }
);
const GoalCounterInfoModal = dynamic<GoalCounterInfoModalProps>(
  () => import('@components/Modal/GoalCounterInfoModal'),
  { ssr: false }
);
const SuggestListItemModal = dynamic<SuggestListItemModalProps>(
  () => import('@components/Modal/SuggestListItemModal'),
  { ssr: false }
);
const SelectedItemsActionBar = dynamic(
  () =>
    import('@components/UserLists/SelectedItemsActionBar').then(
      (mod) => mod.SelectedItemsActionBar
    ),
  { ssr: false }
);
const UnsavedChangesActionBar = dynamic(
  () =>
    import('@components/UserLists/UnsavedChangesActionBar').then(
      (mod) => mod.UnsavedChangesActionBar
    ),
  { ssr: false }
);
const ListContextsModal = dynamic<ListContextsModalProps>(
  () => import('@components/UserLists/Contexts/ListContextsModal'),
  { ssr: false }
);
const ListContextsEditorModal = dynamic<ListContextsEditorModalProps>(
  () => import('@components/UserLists/Contexts/ListContextsEditorModal'),
  { ssr: false }
);
const Markdown = dynamic(() => import('@components/Utils/Markdown'), { ssr: false });
const UserListCard = dynamic(() => import('@components/UserLists/ListCard'), { ssr: false });

export { ListFullItemsReceiver } from './listPageSuspenseMerge';

export function ItemGridSkeleton({ count }: { count: number }) {
  return (
    <Flex gap={3} justifyContent="center" wrap="wrap">
      {Array.from({ length: Math.min(40, count) }).map((_, i) => (
        <ItemCardV2 uniqueID="loading" key={i} isLoading />
      ))}
    </Flex>
  );
}

export type ListPageClientProps = {
  locale: string;
  username: string;
  listId: string;
  core: ListPageClientCore;
  useSuspenseFullLoad: boolean;
  initialPreload: ListItemsData;
  matches: ListItemInfo[];
  similarLists: UserList[];
  /** What a user's dynamic list follows */
  dynamicSource?: DynamicListSource | null;
  /** Set when the owner can embed a goal counter for this list */
  goalCounter?: GoalCounterInfo | null;
  /** Shared notes on some items (badge in the card corner, group by context) */
  contexts?: ListContext[];
  /** Avatars linked to an official list */
  avatars?: ListAvatar[];
  /** Per-collection item_iid lists for client-side quick filter chips */
  quickFilterData?: ListQuickFilterData | null;
  children?: ReactNode;
};

export function ListPageClient({
  locale,
  username,
  listId,
  core,
  useSuspenseFullLoad,
  initialPreload,
  matches,
  similarLists,
  dynamicSource,
  goalCounter,
  contexts: initialContexts,
  avatars,
  quickFilterData = null,
  children,
}: ListPageClientProps) {
  const t = useTranslations();
  const { open, onOpen, onClose } = useDisclosure();
  const { open: isOpenInsert, onOpen: onOpenInsert, onClose: onCloseInsert } = useDisclosure();
  const { open: isOpenSuggest, onOpen: onOpenSuggest, onClose: onCloseSuggest } = useDisclosure();
  const { open: isOpenGoal, onOpen: onOpenGoal, onClose: onCloseGoal } = useDisclosure();
  const { user } = useAuth();

  const state = useListPageState({ locale, username, listId, core, initialPreload });

  const [contexts, setContexts] = useState<ListContext[]>(initialContexts ?? []);
  // the list's saved default; visitors can still switch it on the page
  const [groupByContext, setGroupByContext] = useState(core.list.groupByContext);
  const [selectedContextId, setSelectedContextId] = useState<number | null>(null);
  const [selectedQuickPreset, setSelectedQuickPreset] = useState<ListQuickFilterPreset | null>(
    null
  );
  // undefined = closed, null = open without a focused context
  const [contextsModalFocus, setContextsModalFocus] = useState<number | null | undefined>();
  const [contextsEditorOpen, setContextsEditorOpen] = useState(false);
  const openContextsModal = useCallback((id: number | null) => setContextsModalFocus(id), []);
  const trackContext = useTrackListContext();

  // contexts are list content, like the highlight: admins only on official lists.
  // Official lists only for now.
  const canManageContexts =
    state.list.official &&
    canEditListInfo({ official: state.list.official, ownerId: state.list.owner.id }, user);
  // badge-only contexts don't group, so the switch needs at least one that does
  const hasGroupingContexts = contexts.some(contextGroupsItems);
  const showContextGroups = groupByContext && !state.isEdit && hasGroupingContexts;
  const filterableContexts = useMemo(() => contexts.filter(contextShowsBadge), [contexts]);
  const showContextFilterBar = !showContextGroups && !state.isEdit && filterableContexts.length > 0;
  const activeFilterContext =
    showContextFilterBar && selectedContextId !== null
      ? (filterableContexts.find((ctx) => ctx.internal_id === selectedContextId) ?? null)
      : null;
  const activeFilterIids = useMemo(
    () => (activeFilterContext ? new Set(activeFilterContext.itemIids) : null),
    [activeFilterContext]
  );

  const baseQuickFilterCounts = useMemo(
    () => getQuickFilterCountsFromData(quickFilterData),
    [quickFilterData]
  );

  const visibleQuickPresets = useMemo(
    () => getVisibleQuickFilterPresets(baseQuickFilterCounts),
    [baseQuickFilterCounts]
  );

  const quickFilterSets = useMemo(
    () => ({
      gourmet: new Set(quickFilterData?.items.gourmet ?? []),
      album: new Set(quickFilterData?.items.album ?? []),
      book: new Set(quickFilterData?.items.book ?? []),
      booktastic: new Set(quickFilterData?.items.booktastic ?? []),
    }),
    [quickFilterData]
  );

  const activeQuickIids = selectedQuickPreset ? quickFilterSets[selectedQuickPreset] : null;

  const visibleDisplayedIds = useMemo(
    () =>
      state.displayedItemInfoIds.filter((id) => {
        const info = state.itemInfo[id];
        return !!info && (!info.isHidden || state.onlyHidden);
      }),
    [state.displayedItemInfoIds, state.itemInfo, state.onlyHidden]
  );

  const displayedIdsAfterQuick = useMemo(
    () =>
      activeQuickIids
        ? state.displayedItemInfoIds.filter((id) =>
            activeQuickIids.has(state.itemInfo[id].item_iid)
          )
        : state.displayedItemInfoIds,
    [activeQuickIids, state.displayedItemInfoIds, state.itemInfo]
  );

  const visibleIdsAfterQuick = useMemo(
    () =>
      activeQuickIids
        ? visibleDisplayedIds.filter((id) => activeQuickIids.has(state.itemInfo[id].item_iid))
        : visibleDisplayedIds,
    [activeQuickIids, state.itemInfo, visibleDisplayedIds]
  );

  // Reactive counts for the toolbar quick-filter chips (updates with search, modal filters, onlyHidden)
  const liveQuickFilterCounts: ListQuickFilterCounts = useMemo(() => {
    if (state.isLoading && !state.hasListViewFilter) {
      return baseQuickFilterCounts;
    }

    let gourmet = 0;
    let album = 0;
    let book = 0;
    let booktastic = 0;

    for (const id of visibleDisplayedIds) {
      const iid = state.itemInfo[id].item_iid;
      if (quickFilterSets.gourmet.has(iid)) gourmet++;
      if (quickFilterSets.album.has(iid)) album++;
      if (quickFilterSets.book.has(iid)) book++;
      if (quickFilterSets.booktastic.has(iid)) booktastic++;
    }

    return {
      total: visibleDisplayedIds.length,
      gourmet,
      album,
      book,
      booktastic,
    };
  }, [
    baseQuickFilterCounts,
    quickFilterSets,
    state.hasListViewFilter,
    state.isLoading,
    state.itemInfo,
    visibleDisplayedIds,
  ]);

  const filterTotalCount =
    state.isLoading && !state.hasListViewFilter && !activeQuickIids
      ? state.qtyCount.visible
      : visibleIdsAfterQuick.length;

  const contextCountsById = useMemo(() => {
    const counts = new Map<number, number>();
    if ((state.hasListViewFilter || !!activeQuickIids) && !state.isLoading) {
      const visibleIids = new Set(visibleIdsAfterQuick.map((id) => state.itemInfo[id].item_iid));
      for (const ctx of filterableContexts) {
        let count = 0;
        for (const iid of ctx.itemIids) {
          if (visibleIids.has(iid)) count++;
        }
        counts.set(ctx.internal_id, count);
      }
      return counts;
    }

    for (const ctx of filterableContexts) {
      counts.set(ctx.internal_id, ctx.itemIids.length);
    }
    return counts;
  }, [
    activeQuickIids,
    filterableContexts,
    state.hasListViewFilter,
    state.isLoading,
    state.itemInfo,
    visibleIdsAfterQuick,
  ]);

  const handleSelectContextFilter = useCallback(
    (nextId: number | null) => {
      trackContext('list-context-filter', {
        label: nextId === null ? 'all' : 'context',
        list: state.list.internal_id,
      });
      setSelectedContextId(nextId);
    },
    [state.list.internal_id, trackContext]
  );

  const color = Color(state.list?.colorHex || '#4A5568');
  const rgb = color.rgb().array();

  useKeyboardShortcut('a', onOpenInsert, {
    enabled:
      state.canEdit &&
      !state.isEdit &&
      !state.isLoading &&
      !isOpenInsert &&
      !open &&
      !state.openCreateModal &&
      !state.selectionAction &&
      dynamicListCan(state.list, 'add'),
    altKey: false,
    ctrlKey: false,
    metaKey: false,
  });

  const openFiltersModal = () => {
    window.umami?.track('search-filters-open', { source: 'list' });
    onOpen();
    void state.handleOpenFilters();
  };

  // grouping by context replaces the highlight section: highlighted items go to their groups
  const highlightIds = displayedIdsAfterQuick.filter(
    (id) =>
      !showContextGroups &&
      state.itemInfo[id].isHighlight &&
      (!state.itemInfo[id].isHidden || state.isEdit || state.onlyHidden) &&
      (!activeFilterIids || activeFilterIids.has(state.itemInfo[id].item_iid))
  );

  const filteredMainItemIds = useMemo(
    () =>
      state.mainItemIds.filter((id) => {
        const iid = state.itemInfo[id].item_iid;
        if (activeQuickIids && !activeQuickIids.has(iid)) return false;
        if (activeFilterIids && !activeFilterIids.has(iid)) return false;
        return true;
      }),
    [activeFilterIids, activeQuickIids, state.itemInfo, state.mainItemIds]
  );

  const hasClientFilter = !!activeFilterContext || selectedQuickPreset !== null;
  const hasAnyViewFilter = state.hasListViewFilter || hasClientFilter;

  const effectiveDisplayedIds = useMemo(
    () =>
      activeFilterIids
        ? displayedIdsAfterQuick.filter((id) => activeFilterIids.has(state.itemInfo[id].item_iid))
        : displayedIdsAfterQuick,
    [activeFilterIids, displayedIdsAfterQuick, state.itemInfo]
  );

  const effectiveQtyCount = useMemo(() => {
    if (!hasClientFilter || state.isLoading) return state.qtyCount;
    return computeListQtyCount({
      displayedItemInfoIds: effectiveDisplayedIds,
      itemInfo: state.itemInfo,
      isLoading: false,
      needsFullLoad: false,
      isServerFiltered: true,
      cachedVisibleCount: state.list.itemCount ?? 0,
    });
  }, [
    effectiveDisplayedIds,
    hasClientFilter,
    state.isLoading,
    state.itemInfo,
    state.list.itemCount,
    state.qtyCount,
  ]);

  const allDisplayedSelected = useMemo(
    () => isWholeViewSelected(state.itemSelect, effectiveDisplayedIds),
    [effectiveDisplayedIds, state.itemSelect]
  );

  // The hook doesn't know the quick/context filters: look again at the rows they leave
  const clientFilterOnlyHiddenState = useMemo(() => {
    if (!hasClientFilter) return null;
    const matchingIds = state.matchingItemInfoIds.filter((id) => {
      const iid = state.itemInfo[id].item_iid;
      if (activeQuickIids && !activeQuickIids.has(iid)) return false;
      return !activeFilterIids || activeFilterIids.has(iid);
    });
    if (!matchingIds.length) return null;

    return getOnlyHiddenEmptyState({
      matchingIds,
      itemInfo: state.itemInfo,
      onlyHidden: state.onlyHidden,
      isEdit: state.isEdit,
      isLoading: state.isLoading,
    });
  }, [
    activeFilterIids,
    activeQuickIids,
    hasClientFilter,
    state.isEdit,
    state.isLoading,
    state.itemInfo,
    state.matchingItemInfoIds,
    state.onlyHidden,
  ]);
  const onlyHiddenEmptyState = hasClientFilter
    ? clientFilterOnlyHiddenState
    : state.onlyHiddenEmptyState;

  const showClientFilterEmptyState =
    hasClientFilter &&
    !state.isLoading &&
    !onlyHiddenEmptyState &&
    effectiveDisplayedIds.length === 0;

  // "Suggest missing item" button: non-editors on official, non-dynamic lists
  // (logged-out users too)
  const canSuggestItems = state.list.official && !state.canEdit && !state.list.dynamicType;

  // reopen the suggest modal from `?suggest` (old login-redirect links)
  useEffect(() => {
    if (!canSuggestItems) return;
    if (new URL(window.location.href).searchParams.has('suggest')) onOpenSuggest();
  }, [canSuggestItems, onOpenSuggest]);

  // drop ?suggest once the modal is closed, so a refresh doesn't open it again
  const handleCloseSuggest = () => {
    onCloseSuggest();

    const url = new URL(window.location.href);
    if (!url.searchParams.has('suggest')) return;
    url.searchParams.delete('suggest');
    window.history.replaceState(null, '', url);
  };

  // Keep Suspense children mounted during filter loads so the full-load receiver is not remounted.
  const showMainItemGrid = !state.isLoading || !!state.itemInfoIds.length || useSuspenseFullLoad;

  const activeFilterCount = useMemo(() => countActiveFilters(state.filters), [state.filters]);

  const handleSelectQuickPreset = (preset: ListQuickFilterPreset | null) => {
    setSelectedQuickPreset(preset);
    if (preset !== null) state.setLockSort(true);
  };

  // The modal edits quick and server filters together, so it opens with the active preset merged in
  const modalFilters = useMemo(
    () =>
      selectedQuickPreset
        ? applyQuickFilterPreset(state.filters, selectedQuickPreset)
        : state.filters,
    [selectedQuickPreset, state.filters]
  );

  const handleApplyModalFilters = (nextFilters: SearchFilters) => {
    // A preset this list has goes back to the toolbar; anything else stays a server filter
    const detected = detectActiveQuickFilterPreset(nextFilters);
    const preset = detected && visibleQuickPresets.includes(detected) ? detected : null;
    const serverFilters = preset ? removeQuickFilterPreset(nextFilters, preset) : nextFilters;

    handleSelectQuickPreset(preset);
    if (getChangedFilterKeys(serverFilters, state.filters).length > 0) {
      void state.applyFilters(serverFilters);
    }
  };

  const handleResetModalFilters = () => {
    setSelectedQuickPreset(null);
    if (state.isServerFiltered) void state.applyFilters(defaultFilters);
  };

  const handleResetAllFilters = () => {
    setSelectedQuickPreset(null);
    setSelectedContextId(null);
    state.handleSearch('');
    if (state.isServerFiltered) {
      void state.applyFilters(defaultFilters);
    }
  };

  const handleToggleGroupByContext = (checked: boolean) => {
    trackContext('list-context-group-by', {
      label: checked ? 'on' : 'off',
      default: core.list.groupByContext ? 'on' : 'off',
      list: state.list.internal_id,
    });
    setGroupByContext(checked);
    if (checked) setSelectedContextId(null);
  };

  // No `trackLabel` when the caller already tracked the click (the chip popover's "see all")
  const handleOpenContextsModal = (focusId: number | null, trackLabel?: 'button' | 'more-chip') => {
    if (trackLabel) {
      trackContext('list-contexts-modal', {
        label: trackLabel,
        list: state.list.internal_id,
      });
    }
    openContextsModal(focusId);
  };

  return (
    <ListFullItemsMergeProvider value={state.mergeContext}>
      {/* --- Modals (lazy, gated by open state) --- */}
      {contextsModalFocus !== undefined && (
        <ListContextsModal
          open
          focusId={contextsModalFocus}
          onClose={() => setContextsModalFocus(undefined)}
          contexts={contexts}
          items={state.items}
          activeFilterId={activeFilterContext?.internal_id ?? null}
          onFilter={showContextFilterBar ? handleSelectContextFilter : undefined}
        />
      )}
      {contextsEditorOpen && (
        <ListContextsEditorModal
          list={state.list}
          contexts={contexts}
          onContextsChange={setContexts}
          itemInfo={state.itemInfo}
          items={state.items}
          hasUnsavedChanges={state.hasChanges}
          onItemDatesChange={state.applyItemDates}
          onGroupByContextEnabled={() => {
            setGroupByContext(true);
            setSelectedContextId(null);
            state.enableGroupByContextDefault();
          }}
          onClose={() => setContextsEditorOpen(false)}
        />
      )}
      {open && (
        <SearchFilterModal
          isLists
          source="list"
          isOpen={open}
          onClose={onClose}
          filters={modalFilters}
          stats={state.listStats}
          resetFilters={handleResetModalFilters}
          applyFilters={handleApplyModalFilters}
          quickFilterPresets={visibleQuickPresets}
          quickFilterCounts={baseQuickFilterCounts}
        />
      )}
      {state.openCreateModal && (
        <CreateListModal
          refresh={() => state.refreshList()}
          isOpen={state.openCreateModal}
          list={state.list}
          onClose={() => state.setOpenCreateModal(false)}
          isListPage
        />
      )}
      {!!state.selectionAction && (
        <ItemActionModal
          refresh={() => state.refreshList()}
          isOpen={!!state.selectionAction}
          onClose={() => state.setSelectionAction('')}
          selectedItems={state.selectedItems}
          action={state.selectionAction}
          list={state.list}
        />
      )}
      {isOpenInsert && (
        <AddListItemsModal isOpen={isOpenInsert} onClose={onCloseInsert} list={state.list} />
      )}
      {isOpenGoal && goalCounter && !state.list.official && (
        <GoalCounterModal
          isOpen={isOpenGoal}
          onClose={onCloseGoal}
          listId={state.list.internal_id}
          goalCounter={goalCounter}
        />
      )}
      {isOpenGoal && goalCounter && state.list.official && (
        <GoalCounterInfoModal
          isOpen={isOpenGoal}
          onClose={onCloseGoal}
          list={state.list}
          goalCounter={goalCounter}
        />
      )}
      {isOpenSuggest && (
        <SuggestListItemModal
          isOpen={isOpenSuggest}
          onClose={handleCloseSuggest}
          list={state.list}
        />
      )}

      <ListHeader
        list={state.list}
        canEdit={state.canEdit}
        color={color}
        items={state.items}
        itemInfo={state.itemInfo}
        isLoading={state.isLoading}
        setOpenCreateModal={state.setOpenCreateModal}
        dynamicSource={dynamicSource}
        goalCounter={goalCounter}
        onOpenGoalCounter={onOpenGoal}
        tracksProgress={state.tracksProgress}
        checklistProgress={state.checklistProgress}
        isFiltered={state.isServerFiltered}
        avatars={avatars}
      />

      <Flex mt={5} gap={6} flexFlow="column">
        <ListActionBar
          list={state.list}
          rgb={rgb}
          isLoading={state.isLoading}
          canEdit={state.canEdit}
          isOwner={state.isOwner}
          isLoggedIn={!!user}
          canSuggestItems={canSuggestItems}
          showGoalStep={!!goalCounter && state.list.official}
          isEdit={state.isEdit}
          onToggleEdit={state.toggleEdit}
          onOpenInsert={onOpenInsert}
          onOpenSuggest={onOpenSuggest}
          qtyCount={effectiveQtyCount}
          itemSelect={state.itemSelect}
          allDisplayedSelected={allDisplayedSelected}
          onSelectCheckbox={(checkAll) =>
            state.handleSelectCheckbox(checkAll, effectiveDisplayedIds)
          }
          hiddenCount={state.hiddenCount}
          onlyHidden={state.onlyHidden}
          onToggleOnlyHidden={state.toggleOnlyHidden}
          searchQuery={state.searchQuery}
          onSearchChange={state.handleSearch}
          isServerFiltered={state.isServerFiltered}
          activeFilterCount={activeFilterCount}
          onOpenFilters={openFiltersModal}
          visibleQuickPresets={visibleQuickPresets}
          quickFilterCounts={liveQuickFilterCounts}
          activeQuickPreset={selectedQuickPreset}
          onSelectQuickPreset={handleSelectQuickPreset}
          onResetAllFilters={handleResetAllFilters}
          sortTypes={state.sortTypes}
          sortBy={state.sortInfo.sortBy}
          sortDir={state.sortInfo.sortDir as 'asc' | 'desc'}
          onSortChange={state.handleSortChange}
          contexts={contexts}
          filterableContexts={filterableContexts}
          contextCountsById={contextCountsById}
          filterTotalCount={filterTotalCount}
          showContextFilterBar={showContextFilterBar}
          selectedContextId={activeFilterContext?.internal_id ?? null}
          onSelectContextFilter={handleSelectContextFilter}
          onOpenContextsModal={handleOpenContextsModal}
          hasGroupingContexts={hasGroupingContexts}
          groupByContext={groupByContext}
          onToggleGroupByContext={handleToggleGroupByContext}
          canManageContexts={canManageContexts}
          onOpenContextsEditor={() => setContextsEditorOpen(true)}
        />

        {/* Drag-sort is only available in custom sort without active filters/search. */}
        {state.isEdit && state.sortInfo.sortBy === 'custom' && (
          <Flex flexFlow="column" gap={2}>
            {hasAnyViewFilter && (
              <Text textAlign="center" fontSize="xs" color="orange.300">
                {t('Lists.drag-sort-disabled-filter')}
              </Text>
            )}
            <Center>
              <Field.Root display="flex" alignItems="center" justifyContent="center">
                <Switch.Root
                  colorPalette="whiteAlpha"
                  checked={state.lockSort}
                  disabled={hasAnyViewFilter}
                  onCheckedChange={() => state.setLockSort(!state.lockSort)}
                  display="flex"
                  alignItems="center"
                >
                  <Switch.HiddenInput />
                  <Switch.Label mb="0" color="gray.300">
                    {t('Lists.lock-sort')}
                  </Switch.Label>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Root>
              </Field.Root>
            </Center>
          </Flex>
        )}

        {/* --- Trade matches (seek/have overlap with logged-in user) --- */}
        {matches.length > 0 && (
          <Flex flexFlow="column" gap={3} bg="blackAlpha.400" p={4} borderRadius="md">
            <Box>
              <Heading size="md">
                {t.rich('Lists.you-plus-list', {
                  Badge: (chunk) => (
                    <Badge fontSize={0} verticalAlign="middle">
                      {chunk}
                    </Badge>
                  ),
                  matches: matches.length,
                  listName: state.list.name,
                })}
              </Heading>
              <Text color="gray.400" fontSize="sm">
                {!state.list.official && state.list.purpose === 'trading'
                  ? t('Lists.aka-seek')
                  : t('Lists.aka-have')}
              </Text>
            </Box>
            <Flex gap={3} flexWrap="wrap" w="100%" justifyContent="center">
              {[...matches]
                .sort((a, b) =>
                  sortListItemsV2(a, b, state.sortInfo.sortBy, state.sortInfo.sortDir, state.items)
                )
                .map((itemMatch) => (
                  <ItemCardV2
                    small
                    uniqueID="list-match"
                    item={state.items[itemMatch.item_iid]}
                    key={itemMatch.item_iid}
                    capValue={itemMatch.capValue}
                    quantity={itemMatch.amount}
                  />
                ))}
            </Flex>
          </Flex>
        )}

        {/* --- Highlight section (pinned items) --- */}
        {highlightIds.length > 0 && (
          <Flex
            gap={3}
            flexFlow="column"
            p={3}
            bg="blackAlpha.500"
            borderRadius="md"
            boxShadow="sm"
          >
            <Center flexFlow="column">
              <Flex
                mb={3}
                alignItems="center"
                gap={1}
                flexWrap="wrap"
                justifyContent="center"
                textAlign="center"
                flexFlow="column"
              >
                <Heading size="lg">
                  {state.list.highlight
                    ? state.list.highlight
                    : state.list.official
                      ? t('Lists.exclusives')
                      : t('Lists.highlights')}
                </Heading>
                {state.list.highlightText && (
                  <Text as="div" fontSize="sm" color="whiteAlpha.800">
                    <Markdown>{state.list.highlightText}</Markdown>
                  </Text>
                )}
              </Flex>
              {state.isEdit && (
                <Text fontSize="xs" fontStyle="italic">
                  {t('Lists.highlights-text')}
                </Text>
              )}
            </Center>
            <Flex px={[1, 3]} flexFlow="column">
              <ItemList
                onClick={state.selectItem}
                ids={highlightIds}
                showHidden={state.onlyHidden}
                list={state.list}
                itemInfo={state.itemInfo}
                items={state.items}
                itemSelect={state.itemSelect}
                editMode={state.isEdit}
                activateSort={false}
                onSort={state.handleSort}
                onChange={state.handleItemInfoChange}
                onListAction={state.canEdit ? state.cntxAction : undefined}
              />
            </Flex>
          </Flex>
        )}

        {/* Full-grid skeleton when async load cleared rows (e.g. filter apply). */}
        {state.isLoading && !state.itemInfoIds.length && (
          <Flex gap={3} justifyContent="center" wrap="wrap">
            {Array.from({ length: Math.min(8 * 5, state.list.itemCount ?? 40) }).map((_, i) => (
              <ItemCardV2 uniqueID="loading" key={i} isLoading />
            ))}
          </Flex>
        )}

        {onlyHiddenEmptyState && (
          <OnlyHiddenEmptyState
            state={onlyHiddenEmptyState}
            isChecklist={isChecklist(state.list)}
            onToggle={state.toggleOnlyHidden}
          />
        )}

        {showClientFilterEmptyState && (
          <Flex
            flexFlow="column"
            alignItems="center"
            gap={3}
            p={6}
            bg="blackAlpha.400"
            borderRadius="md"
            textAlign="center"
          >
            <Text fontSize="sm" color="gray.300">
              {t(activeFilterContext ? 'Lists.contexts-filter-empty' : 'Lists.quick-filter-empty')}
            </Text>
            <Button
              size="sm"
              variant="subtle"
              onClick={() => {
                setSelectedContextId(null);
                setSelectedQuickPreset(null);
              }}
            >
              {t('Lists.contexts-filter-clear')}
            </Button>
          </Flex>
        )}

        {/* Tier 2 Suspense slot ({children}) + main item grid. */}
        {showMainItemGrid && (
          <Flex flexFlow="column">
            {children}
            {showContextGroups ? (
              <ListContextGroups
                contexts={contexts}
                list={state.list}
                sortType={state.sortInfo.sortBy}
                onClick={state.selectItem}
                ids={displayedIdsAfterQuick}
                showHidden={state.onlyHidden}
                itemInfo={state.itemInfo}
                items={state.items}
                itemSelect={state.itemSelect}
                onSort={state.handleSort}
                onChange={state.handleItemInfoChange}
                onListAction={state.canEdit ? state.cntxAction : undefined}
              />
            ) : (
              <ItemList
                list={state.list}
                sortType={state.sortInfo.sortBy}
                onClick={state.selectItem}
                ids={filteredMainItemIds}
                showHidden={state.onlyHidden}
                itemInfo={state.itemInfo}
                items={state.items}
                itemSelect={state.itemSelect}
                editMode={state.isEdit}
                activateSort={state.isEdit && !state.lockSort && !hasAnyViewFilter}
                onSort={state.handleSort}
                onChange={state.handleItemInfoChange}
                onListAction={state.canEdit ? state.cntxAction : undefined}
              />
            )}
          </Flex>
        )}
      </Flex>

      {similarLists.length > 0 && (
        <Flex flexFlow="column" mt={10} gap={3} p={5} borderRadius="lg" bg="blackAlpha.500">
          <Heading size="lg">{t('Lists.similar-lists')}</Heading>
          <Flex gap={5} flexWrap="wrap" justifyContent="center">
            {similarLists.map((similarList) => (
              <UserListCard
                isSmall
                key={similarList.internal_id}
                list={similarList}
                utm_content="similar-lists"
              />
            ))}
          </Flex>
        </Flex>
      )}

      {state.isEdit && state.itemSelect.length > 0 && (
        <SelectedItemsActionBar
          selectedItems={state.selectedItems}
          allChecked={allDisplayedSelected}
          canRemove={dynamicListCan(state.list, 'remove')}
          isChecklist={isChecklist(state.list)}
          onSelectItems={(checkAll) => state.handleSelectCheckbox(checkAll, effectiveDisplayedIds)}
          onClearSelection={() => state.setItemSelect([])}
          onToggleField={state.handleSelectedItemsBulkChange}
          onAction={state.setSelectionAction}
        />
      )}
      {state.hasChanges && (
        <UnsavedChangesActionBar
          open={state.hasChanges}
          offsetBottom={state.isEdit && state.itemSelect.length > 0}
          onCancel={() => state.refreshList()}
          onSave={state.saveChanges}
        />
      )}
    </ListFullItemsMergeProvider>
  );
}
