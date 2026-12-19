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
import { useEffect, type ReactNode } from 'react';
import type { DynamicListSource, ListAvatar, ListContext, ListItemInfo, UserList } from '@types';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import Color from 'color';
import { ItemActionModalProps } from '@components/Modal/ItemActionModal';
import { CreateListModalProps } from '@components/Modal/CreateListModal';
import dynamic from 'next/dynamic';
import ListHeader from '@components/UserLists/ListHeader';
import { OnlyHiddenEmptyState } from '@components/UserLists/OnlyHiddenEmptyState';
import { ListToolbar } from '@components/UserLists/ListToolbar/ListToolbar';
import { dynamicListCan } from '@utils/utils';
import { isChecklist } from '@utils/list/dynamicListLabels';
import { sortListItemsV2 } from '@utils/item/v2';
import { useTranslations } from 'next-intl';
import { SearchFilterModalProps } from '@components/Search/SearchFiltersModal';
import type { ListQuickFilterData } from '@utils/list/listQuickFilters';
import { AddListItemsModalProps } from '@components/Modal/AddListItemsModal';
import { SuggestListItemModalProps } from '@components/Modal/SuggestListItemModal';
import type { GoalCounterModalProps } from '@components/Modal/GoalCounterModal';
import type { GoalCounterInfoModalProps } from '@components/Modal/GoalCounterInfoModal';
import type { GoalCounterInfo } from '@utils/goalCounter/eligibility';
import { ItemList } from '@components/UserLists/ItemList';
import { useKeyboardShortcut } from '@utils/useKeyboardShortcut';
import { ListContextGroups } from '@components/UserLists/Contexts/ListContextGroups';
import type { ListContextsModalProps } from '@components/UserLists/Contexts/ListContextsModal';
import type { ListContextsEditorModalProps } from '@components/UserLists/Contexts/ListContextsEditorModal';
import type { ListItemsData, ListPageClientCore } from './listPage';
import { useListPageState } from './useListPageState';
import { useListViewFilters } from './useListViewFilters';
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
  contexts: initialContexts = [],
  avatars,
  quickFilterData = null,
  children,
}: ListPageClientProps) {
  const t = useTranslations();
  const { open, onOpen, onClose } = useDisclosure();
  const { open: isOpenInsert, onOpen: onOpenInsert, onClose: onCloseInsert } = useDisclosure();
  const { open: isOpenSuggest, onOpen: onOpenSuggest, onClose: onCloseSuggest } = useDisclosure();
  const { open: isOpenGoal, onOpen: onOpenGoal, onClose: onCloseGoal } = useDisclosure();

  const state = useListPageState({ locale, username, listId, core, initialPreload });

  const view = useListViewFilters({
    state,
    initialContexts,
    groupByContextDefault: core.list.groupByContext,
    quickFilterData,
  });
  const { rows, quickFilters, contextView, serverFilters } = view;

  const color = Color(state.list?.colorHex || '#4A5568');

  const openInsert = (source: 'toolbar' | 'shortcut') => {
    window.umami?.track('list-add-items', { source });
    onOpenInsert();
  };

  useKeyboardShortcut('a', () => openInsert('shortcut'), {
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

  return (
    <ListFullItemsMergeProvider value={state.mergeContext}>
      {/* --- Modals (lazy, gated by open state) --- */}
      {contextView.modalFocus !== undefined && (
        <ListContextsModal
          open
          focusId={contextView.modalFocus}
          onClose={contextView.closeModal}
          contexts={contextView.contexts}
          items={state.items}
          activeFilterId={contextView.activeId}
          onFilter={contextView.showFilterBar ? contextView.select : undefined}
        />
      )}
      {contextView.isEditorOpen && (
        <ListContextsEditorModal
          list={state.list}
          contexts={contextView.contexts}
          onContextsChange={contextView.setContexts}
          itemInfo={state.itemInfo}
          items={state.items}
          hasUnsavedChanges={state.hasChanges}
          onItemDatesChange={state.applyItemDates}
          onGroupByContextEnabled={contextView.handleGroupsEnabled}
          onClose={contextView.closeEditor}
        />
      )}
      {open && (
        <SearchFilterModal
          isLists
          source="list"
          isOpen={open}
          onClose={onClose}
          filters={serverFilters.modalFilters}
          stats={state.listStats}
          resetFilters={serverFilters.reset}
          applyFilters={serverFilters.apply}
          quickFilterPresets={quickFilters.presets}
          quickFilterCounts={quickFilters.listCounts}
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
        <ListToolbar
          state={state}
          view={view}
          canSuggestItems={canSuggestItems}
          showGoalStep={!!goalCounter && state.list.official}
          onOpenInsert={() => openInsert('toolbar')}
          onOpenSuggest={onOpenSuggest}
          onOpenFilters={openFiltersModal}
        />

        {/* Drag-sort is only available in custom sort without active filters/search. */}
        {state.isEdit && state.sortInfo.sortBy === 'custom' && (
          <Flex flexFlow="column" gap={2}>
            {view.isFiltered && (
              <Text textAlign="center" fontSize="xs" color="orange.300">
                {t('Lists.drag-sort-disabled-filter')}
              </Text>
            )}
            <Center>
              <Field.Root display="flex" alignItems="center" justifyContent="center">
                <Switch.Root
                  colorPalette="whiteAlpha"
                  checked={state.lockSort}
                  disabled={view.isFiltered}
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
        {rows.highlightIds.length > 0 && (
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
                ids={rows.highlightIds}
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

        {rows.onlyHiddenEmptyState && (
          <OnlyHiddenEmptyState
            state={rows.onlyHiddenEmptyState}
            isChecklist={isChecklist(state.list)}
            onToggle={state.toggleOnlyHidden}
          />
        )}

        {rows.isEmptyByFilter && (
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
              {t(
                contextView.activeId !== null
                  ? 'Lists.contexts-filter-empty'
                  : 'Lists.quick-filter-empty'
              )}
            </Text>
            <Button size="sm" variant="subtle" onClick={view.clearClientFilters}>
              {t('Lists.contexts-filter-clear')}
            </Button>
          </Flex>
        )}

        {/* Tier 2 Suspense slot ({children}) + main item grid. */}
        {showMainItemGrid && (
          <Flex flexFlow="column">
            {children}
            {contextView.showGroups ? (
              <ListContextGroups
                contexts={contextView.contexts}
                list={state.list}
                sortType={state.sortInfo.sortBy}
                onClick={state.selectItem}
                ids={rows.ids}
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
                ids={rows.mainIds}
                showHidden={state.onlyHidden}
                itemInfo={state.itemInfo}
                items={state.items}
                itemSelect={state.itemSelect}
                editMode={state.isEdit}
                activateSort={state.isEdit && !state.lockSort && !view.isFiltered}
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
          allChecked={rows.isWholeSelected}
          canRemove={dynamicListCan(state.list, 'remove')}
          isChecklist={isChecklist(state.list)}
          onSelectItems={(checkAll) => state.handleSelectCheckbox(checkAll, rows.ids)}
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
