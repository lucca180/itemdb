'use client';

import {
  Badge,
  Box,
  Flex,
  Heading,
  Text,
  Button,
  Center,
  HStack,
  Field,
  Switch,
  IconButton,
  useDisclosure,
  Kbd,
} from '@chakra-ui/react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { DynamicListSource, ListAvatar, ListContext, ListItemInfo, UserList } from '@types';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import Color from 'color';
import { ItemActionModalProps } from '@components/Modal/ItemActionModal';
import { CreateListModalProps } from '@components/Modal/CreateListModal';
import dynamic from 'next/dynamic';
import ListHeader from '@components/UserLists/ListHeader';
import { OnlyHiddenEmptyState } from '@components/UserLists/OnlyHiddenEmptyState';
import { CreateLinkedListButton } from '@components/DynamicLists/CreateLinkedList';
import { dynamicListCan } from '@utils/utils';
import { isChecklist } from '@utils/list/dynamicListLabels';
import { sortListItemsV2 } from '@utils/item/v2';
import { SearchList } from '@components/Search/SearchLists';
import { SortSelect } from '@components/Input/SortSelect';
import { SelectItemsCheckbox } from '@components/Input/SelectItemsCheckbox';
import { useTranslations } from 'next-intl';
import { BsFilter } from 'react-icons/bs';
import { SearchFilterModalProps } from '@components/Search/SearchFiltersModal';
import { defaultFilters } from '@utils/parseFilters';
import { AddListItemsModalProps } from '@components/Modal/AddListItemsModal';
import { SuggestListItemModalProps } from '@components/Modal/SuggestListItemModal';
import type { GoalCounterModalProps } from '@components/Modal/GoalCounterModal';
import type { GoalCounterInfoModalProps } from '@components/Modal/GoalCounterInfoModal';
import type { GoalCounterInfo } from '@utils/goalCounter/eligibility';
import { ItemList } from '@components/UserLists/ItemList';
import { BiHelpCircle } from 'react-icons/bi';
import A11yTooltip from '@components/Utils/Tooltip';
import { useKeyboardShortcut } from '@utils/useKeyboardShortcut';
import { useAuth } from '@utils/auth';
import { canEditListInfo } from '@utils/list/listPermissions';
import { contextGroupsItems, contextShowsBadge } from '@utils/list/listContexts';
import { ListContextFilterBar } from '@components/UserLists/Contexts/ListContextFilterBar';
import { ListContextGroups } from '@components/UserLists/Contexts/ListContextGroups';
import { useTrackListContext } from '@components/UserLists/Contexts/ListContextPopover';
import type { ListContextsModalProps } from '@components/UserLists/Contexts/ListContextsModal';
import type { ListContextsEditorModalProps } from '@components/UserLists/Contexts/ListContextsEditorModal';
import { LuPencil } from 'react-icons/lu';
import type { ListItemsData, ListPageClientCore } from './listPage';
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

  const visibleDisplayedIds = useMemo(
    () =>
      state.displayedItemInfoIds.filter((id) => {
        const info = state.itemInfo[id];
        return !!info && (!info.isHidden || state.onlyHidden);
      }),
    [state.displayedItemInfoIds, state.itemInfo, state.onlyHidden]
  );

  const filterTotalCount =
    state.isLoading && !state.hasListViewFilter
      ? state.qtyCount.visible
      : visibleDisplayedIds.length;

  const contextCountsById = useMemo(() => {
    const counts = new Map<number, number>();
    if (state.hasListViewFilter && !state.isLoading) {
      const visibleIids = new Set(visibleDisplayedIds.map((id) => state.itemInfo[id].item_iid));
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
    filterableContexts,
    state.hasListViewFilter,
    state.isLoading,
    state.itemInfo,
    visibleDisplayedIds,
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
  const highlightIds = state.displayedItemInfoIds.filter(
    (id) =>
      !showContextGroups &&
      state.itemInfo[id].isHighlight &&
      (!state.itemInfo[id].isHidden || state.isEdit || state.onlyHidden) &&
      (!activeFilterIids || activeFilterIids.has(state.itemInfo[id].item_iid))
  );

  const filteredMainItemIds = useMemo(
    () =>
      activeFilterIids
        ? state.mainItemIds.filter((id) => activeFilterIids.has(state.itemInfo[id].item_iid))
        : state.mainItemIds,
    [activeFilterIids, state.itemInfo, state.mainItemIds]
  );

  const showContextFilterEmptyState =
    !!activeFilterContext &&
    !state.isLoading &&
    !state.onlyHiddenEmptyState &&
    highlightIds.length === 0 &&
    filteredMainItemIds.length === 0;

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

  // In edit mode the item count is gone, but the view must still be switchable
  const onlyHiddenSwitch = state.canEdit && (state.hiddenCount > 0 || state.onlyHidden) && (
    <Field.Root display="flex" alignItems="center" justifyContent="center" w="auto">
      <Switch.Root
        colorPalette="whiteAlpha"
        checked={state.onlyHidden}
        onCheckedChange={({ checked }) => {
          // A data attribute here counts twice: the label click also clicks its hidden input
          window.umami?.track('list-only-hidden', { label: checked ? 'on' : 'off' });
          state.toggleOnlyHidden();
        }}
        display="flex"
        alignItems="center"
        disabled={state.isLoading}
      >
        <Switch.HiddenInput />
        <Switch.Label mb="0" color="gray.300" fontSize="sm">
          {t(isChecklist(state.list) ? 'Lists.only-collected' : 'Lists.only-hidden')}
        </Switch.Label>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Root>
    </Field.Root>
  );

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
          filters={state.filters}
          stats={state.listStats}
          onChange={(nextFilters) => state.setFilters(nextFilters)}
          resetFilters={() => state.applyFilters(defaultFilters)}
          applyFilters={() => state.applyFilters()}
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
        <Flex flexFlow="column" gap={3}>
          {/* --- Toolbar: add items, counts, filters, search, sort --- */}
          <Flex
            justifyContent="space-between"
            alignItems="center"
            gap={3}
            flexFlow={{ base: 'column-reverse', lg: 'row' }}
          >
            {!state.isEdit && (
              <HStack flexWrap="wrap" justifyContent={{ base: 'center', lg: 'flex-start' }}>
                {state.canEdit && dynamicListCan(state.list, 'add') && (
                  <Button onClick={onOpenInsert} loading={state.isLoading}>
                    {t('Lists.add-items')}{' '}
                    <Kbd ml={2} fontSize="xs">
                      A
                    </Kbd>
                  </Button>
                )}
                {canSuggestItems && (
                  <Button
                    onClick={onOpenSuggest}
                    loading={state.isLoading}
                    variant="ghost"
                    colorPalette="red"
                    data-umami-event="suggest-missing-item"
                    data-umami-event-auth={user ? 'logged-in' : 'logged-out'}
                  >
                    {t('Lists.suggest-missing-item')}
                  </Button>
                )}
                {(state.isOwner || state.list.official || state.list.canBeLinked) && (
                  <CreateLinkedListButton
                    list={state.list}
                    isLoading={state.isLoading}
                    showGoalStep={!!goalCounter && state.list.official}
                  />
                )}
                <HStack gap={1}>
                  <Text as="div" color="gray.300" fontSize="sm">
                    {t('Lists.itemcount-items', {
                      itemCount: state.onlyHidden
                        ? state.qtyCount.totalQty
                        : state.qtyCount.visibleQty,
                    })}
                  </Text>
                  <A11yTooltip
                    position="right"
                    label={t.rich('Lists.itemcount-info-tooltip', {
                      br: () => <br />,
                      unique: state.qtyCount.visible,
                      hidden: state.qtyCount.hidden,
                      total: state.qtyCount.totalQty,
                    })}
                  >
                    <IconButton aria-label="Item Count Info" size="xs" variant="ghost">
                      <BiHelpCircle />
                    </IconButton>
                  </A11yTooltip>
                </HStack>
                {onlyHiddenSwitch}
              </HStack>
            )}

            {state.isEdit && (
              <Flex gap={3} flexWrap="wrap" justifyContent="center" alignItems="center">
                <Box bg={`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]},.35)`} p={2} borderRadius="md">
                  <SelectItemsCheckbox
                    checked={state.itemSelect}
                    allChecked={state.itemSelect.length === state.displayedItemInfoIds.length}
                    onClick={state.handleSelectCheckbox}
                  />
                </Box>
                {onlyHiddenSwitch}
              </Flex>
            )}

            <HStack
              flex="0 0 auto"
              minW={{ base: 'none', md: 400 }}
              justifyContent={['center', 'flex-end']}
              flexWrap="wrap"
            >
              <IconButton
                loading={state.isLoading}
                aria-label="search filters"
                onClick={openFiltersModal}
                colorPalette={state.isServerFiltered ? 'blue' : undefined}
              >
                <BsFilter />
              </IconButton>
              <SearchList
                disabled={state.isLoading}
                onChange={state.handleSearch}
                value={state.searchQuery}
              />
              {state.canEdit && (
                <Field.Root display="flex" alignItems="center" justifyContent="center" w="auto">
                  <Switch.Root
                    colorPalette="whiteAlpha"
                    checked={state.isEdit}
                    onCheckedChange={state.toggleEdit}
                    display="flex"
                    alignItems="center"
                    disabled={state.isLoading}
                  >
                    <Switch.HiddenInput />
                    <Switch.Label mb="0" color="gray.300" fontSize="sm">
                      {t('General.edit-mode')}
                    </Switch.Label>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Root>
                </Field.Root>
              )}
              <HStack>
                <Text
                  flex="0 0 auto"
                  color="gray.300"
                  fontSize="sm"
                  display={{ base: 'none', md: 'inherit' }}
                >
                  {t('General.sort-by')}
                </Text>
                <SortSelect
                  sortTypes={state.sortTypes}
                  sortBy={state.sortInfo.sortBy}
                  onClick={state.handleSortChange}
                  sortDir={state.sortInfo.sortDir as 'asc' | 'desc'}
                  disabled={state.isLoading}
                />
              </HStack>
            </HStack>
          </Flex>

          {/* --- Contexts: filter chips, modal, group by, manage --- */}
          {(contexts.length > 0 || canManageContexts) &&
            (contexts.length > 0 && !state.isEdit ? (
              <Flex
                gap={{ base: 2.5, md: 3 }}
                flexFlow={{ base: 'column', md: 'row' }}
                alignItems="center"
                justifyContent="space-between"
              >
                <Flex
                  gap={2}
                  flexWrap="wrap"
                  justifyContent={{ base: 'center', md: 'flex-start' }}
                  alignItems="center"
                  flex="1"
                  minW={0}
                >
                  {showContextFilterBar && (
                    <ListContextFilterBar
                      contexts={filterableContexts}
                      countsById={contextCountsById}
                      totalCount={filterTotalCount}
                      selectedContextId={activeFilterContext?.internal_id ?? null}
                      onSelect={handleSelectContextFilter}
                      onSeeAll={openContextsModal}
                      onOpenModal={() => {
                        trackContext('list-contexts-modal', {
                          label: 'more-chip',
                          list: state.list.internal_id,
                        });
                        openContextsModal(null);
                      }}
                    />
                  )}
                  {(!showContextFilterBar || filterableContexts.length < contexts.length) && (
                    <Button
                      size="xs"
                      variant="subtle"
                      borderRadius="full"
                      onClick={() => {
                        trackContext('list-contexts-modal', {
                          label: 'button',
                          list: state.list.internal_id,
                        });
                        openContextsModal(null);
                      }}
                    >
                      {t('Lists.contexts-button', { count: contexts.length })}
                    </Button>
                  )}
                </Flex>

                {(hasGroupingContexts || canManageContexts) && (
                  <HStack
                    gap={3}
                    flex="0 0 auto"
                    flexWrap="wrap"
                    justifyContent="center"
                    alignItems="center"
                  >
                    {hasGroupingContexts && (
                      <Switch.Root
                        size="sm"
                        colorPalette="whiteAlpha"
                        checked={groupByContext}
                        onCheckedChange={(e) => {
                          // A data attribute here counts twice: the label click also clicks its hidden input
                          trackContext('list-context-group-by', {
                            label: e.checked ? 'on' : 'off',
                            default: core.list.groupByContext ? 'on' : 'off',
                            list: state.list.internal_id,
                          });
                          setGroupByContext(e.checked);
                          if (e.checked) setSelectedContextId(null);
                        }}
                        display="flex"
                        alignItems="center"
                      >
                        <Switch.HiddenInput />
                        <Switch.Label mb="0" color="gray.300" fontSize="xs">
                          {t('Lists.contexts-group-by')}
                        </Switch.Label>
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                      </Switch.Root>
                    )}
                    {canManageContexts && (
                      <Button
                        size="xs"
                        variant="ghost"
                        color="gray.300"
                        _hover={{ color: 'white', bg: 'whiteAlpha.100' }}
                        loading={state.isLoading}
                        onClick={() => setContextsEditorOpen(true)}
                      >
                        <LuPencil /> {t('Lists.contexts-manage')}
                      </Button>
                    )}
                  </HStack>
                )}
              </Flex>
            ) : (
              <Flex gap={2} flexWrap="wrap" justifyContent="center" alignItems="center">
                {contexts.length > 0 && (
                  <Button
                    size="xs"
                    variant="subtle"
                    onClick={() => {
                      trackContext('list-contexts-modal', {
                        label: 'button',
                        list: state.list.internal_id,
                      });
                      openContextsModal(null);
                    }}
                  >
                    {t('Lists.contexts-button', { count: contexts.length })}
                  </Button>
                )}
                {canManageContexts && (
                  <Button
                    size="xs"
                    variant="ghost"
                    color="gray.300"
                    _hover={{ color: 'white', bg: 'whiteAlpha.100' }}
                    loading={state.isLoading}
                    onClick={() => setContextsEditorOpen(true)}
                  >
                    <LuPencil /> {t('Lists.contexts-manage')}
                  </Button>
                )}
              </Flex>
            ))}
        </Flex>

        {!state.isEdit && state.canEdit && (
          <Text
            textAlign="center"
            fontSize="xs"
            color="gray.400"
            display={{ base: 'none', md: 'inline' }}
          >
            {t('General.tip')}: {t('Lists.user-list-tip-1')}
          </Text>
        )}

        {/* Drag-sort is only available in custom sort without active filters/search. */}
        {state.isEdit && state.sortInfo.sortBy === 'custom' && (
          <Flex flexFlow="column" gap={2}>
            {state.hasListViewFilter && (
              <Text textAlign="center" fontSize="xs" color="orange.300">
                {t('Lists.drag-sort-disabled-filter')}
              </Text>
            )}
            <Center>
              <Field.Root display="flex" alignItems="center" justifyContent="center">
                <Switch.Root
                  colorPalette="whiteAlpha"
                  checked={state.lockSort}
                  disabled={state.hasListViewFilter}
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

        {state.onlyHiddenEmptyState && (
          <OnlyHiddenEmptyState
            state={state.onlyHiddenEmptyState}
            isChecklist={isChecklist(state.list)}
            onToggle={state.toggleOnlyHidden}
          />
        )}

        {showContextFilterEmptyState && (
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
              {t('Lists.contexts-filter-empty')}
            </Text>
            <Button size="sm" variant="subtle" onClick={() => setSelectedContextId(null)}>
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
                ids={state.displayedItemInfoIds}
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
                activateSort={state.isEdit && !state.lockSort && !state.hasListViewFilter}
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
          totalItems={state.displayedItemInfoIds.length}
          canRemove={dynamicListCan(state.list, 'remove')}
          isChecklist={isChecklist(state.list)}
          onSelectItems={state.handleSelectCheckbox}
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
