'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Box, Button, Flex, HStack, Icon, VStack } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { LuRotateCcw } from 'react-icons/lu';
import type { ListPageState } from '@app/[locale]/lists/[username]/[list_id]/useListPageState';
import type { ListViewFilters } from '@app/[locale]/lists/[username]/[list_id]/useListViewFilters';
import { dynamicListCan } from '@utils/utils';
import { ListContextFilterBar } from '@components/UserLists/Contexts/ListContextFilterBar';
import { buildListToolbarAccent } from './toolbarAccent';
import { ToolbarActions, ToolbarSelectAll } from './ToolbarActions';
import { ActiveQuickFilterPill, ToolbarFilters } from './ToolbarFilters';
import { ToolbarEditSwitch, ToolbarItemCount } from './ToolbarMeta';
import { ToolbarSearch } from './ToolbarSearch';
import { ToolbarSort } from './ToolbarSort';
import { ToolbarViewMenu } from './ToolbarViewMenu';

type ListToolbarProps = {
  state: ListPageState;
  view: ListViewFilters;
  canSuggestItems: boolean;
  showGoalStep: boolean;
  onOpenInsert: () => void;
  onOpenSuggest: () => void;
  onOpenFilters: () => void;
};

/**
 * Layout of the list page toolbar. `state` and `view` stop here: each piece gets only the values it
 * uses, because both objects are new on every render and would re-render all of them.
 */
export function ListToolbar({
  state,
  view,
  canSuggestItems,
  showGoalStep,
  onOpenInsert,
  onOpenSuggest,
  onOpenFilters,
}: ListToolbarProps) {
  const { list, isLoading, isEdit, canEdit, isOwner, searchQuery } = state;
  const { rows, quickFilters, contextView, serverFilters, resetAll } = view;
  const { showFilterBar } = contextView;

  const accent = buildListToolbarAccent(list.colorHex);
  const hasQuickFilter = quickFilters.active !== null;
  const canReset =
    state.isServerFiltered ||
    hasQuickFilter ||
    contextView.activeId !== null ||
    !!searchQuery.trim();

  const hasLeftActions =
    isEdit ||
    (canEdit && dynamicListCan(list, 'add')) ||
    canSuggestItems ||
    isOwner ||
    list.official ||
    list.canBeLinked;

  // Keep the count and `Edit Mode` in the panel's 2nd row across edit mode toggles whenever the
  // list uses the inline context filter bar (has filterable contexts and isn't grouped).
  const hasPanelMetaRow =
    (!contextView.isGrouped || !contextView.hasGroups) && contextView.filterable.length > 0;

  const handleReset = () => {
    // what was narrowing the list when the user gave up on it
    window.umami?.track('list-filters-reset', {
      search: !!searchQuery.trim(),
      quick: hasQuickFilter,
      context: contextView.activeId !== null,
      advanced: state.isServerFiltered,
    });
    resetAll();
  };

  const resetProps = { color: accent.resetText, disabled: isLoading, onClick: handleReset };
  const quickFilterPill = (
    <ActiveQuickFilterPill quickFilters={quickFilters} isLoading={isLoading} />
  );
  const editSwitch = canEdit && (
    <ToolbarEditSwitch isEdit={isEdit} disabled={isLoading} onToggle={state.toggleEdit} />
  );
  const itemCount = !isEdit && (
    <ToolbarItemCount qtyCount={rows.qtyCount} onlyHidden={state.onlyHidden}>
      {!hasPanelMetaRow && !hasQuickFilter && canReset && (
        <ResetButton {...resetProps} size="2xs" ml={1} />
      )}
    </ToolbarItemCount>
  );

  return (
    <VStack align="stretch" gap={2}>
      <Box
        borderRadius="xl"
        bg="blackAlpha.400"
        borderWidth="1px"
        borderColor="whiteAlpha.200"
        p={2.5}
      >
        <VStack align="stretch" gap={2}>
          {/* Primary row: list actions (left), search, filters, view and sort (right) */}
          <Flex
            gap={2}
            flexDir={{ base: 'column', md: 'row' }}
            align={{ base: 'stretch', md: 'center' }}
            justify="space-between"
          >
            {hasLeftActions && (
              <Flex
                gap={1.5}
                align="center"
                justify={{ base: 'center', md: 'flex-start' }}
                flexWrap="wrap"
                flexShrink={0}
              >
                {isEdit ? (
                  <ToolbarSelectAll
                    itemSelect={state.itemSelect}
                    allChecked={rows.isWholeSelected}
                    color={list.colorHex}
                    onSelect={(checkAll) => state.handleSelectCheckbox(checkAll, rows.ids)}
                  />
                ) : (
                  <ToolbarActions
                    list={list}
                    canEdit={canEdit}
                    isOwner={isOwner}
                    isLoading={isLoading}
                    canSuggestItems={canSuggestItems}
                    showGoalStep={showGoalStep}
                    onOpenInsert={onOpenInsert}
                    onOpenSuggest={onOpenSuggest}
                  />
                )}
              </Flex>
            )}

            <HStack
              gap={1.5}
              w={{ base: 'full', md: 'auto' }}
              ml={{ md: hasLeftActions ? 0 : 'auto' }}
              flexShrink={0}
              justify={{ base: 'center', md: 'flex-end' }}
            >
              <ToolbarSearch
                value={searchQuery}
                onChange={state.handleSearch}
                disabled={isLoading}
              />
              <ToolbarFilters
                quickFilters={quickFilters}
                serverFilterCount={serverFilters.count}
                isServerFiltered={state.isServerFiltered}
                isLoading={isLoading}
                accent={accent}
                onOpenModal={onOpenFilters}
              />
              <ToolbarViewMenu
                list={list}
                canEdit={canEdit}
                isEdit={isEdit}
                isLoading={isLoading}
                hiddenCount={state.hiddenCount}
                onlyHidden={state.onlyHidden}
                onToggleOnlyHidden={state.toggleOnlyHidden}
                contextView={contextView}
                accent={accent}
              />
              <ToolbarSort
                sortTypes={state.sortTypes}
                sortBy={state.sortInfo.sortBy}
                sortDir={state.sortInfo.sortDir as 'asc' | 'desc'}
                onClick={state.handleSortChange}
                disabled={isLoading}
              />
            </HStack>
          </Flex>

          {/* Secondary row: always there with inline contexts (so `Edit Mode` never jumps when
              toggled), otherwise only while a quick filter is active. */}
          {hasPanelMetaRow && (
            <Flex
              pt={2}
              borderTopWidth="1px"
              borderColor="whiteAlpha.100"
              gap={2.5}
              flexDir={{ base: 'column', md: 'row' }}
              align={{ base: 'stretch', md: 'center' }}
              justify="space-between"
              flexWrap="nowrap"
            >
              {showFilterBar || canReset ? (
                <Flex flex="1" minW={0} minH="28px" align="center" gap={2}>
                  <Box minW={0} flex="1 1 auto">
                    <SingleLineChipRail>
                      {showFilterBar && (
                        <ListContextFilterBar
                          nowrap
                          contexts={contextView.filterable}
                          countsById={contextView.countsById}
                          totalCount={contextView.totalCount}
                          selectedContextId={contextView.activeId}
                          onSelect={contextView.select}
                          onSeeAll={(id) => contextView.openModal(id)}
                          onOpenModal={() => contextView.openModal(null, 'more-chip')}
                          allActiveStyle={{
                            bg: accent.solidBg,
                            hoverBg: accent.solidHoverBg,
                            color: accent.solidText,
                            borderColor: accent.solidBg,
                          }}
                        />
                      )}
                      {quickFilterPill}
                    </SingleLineChipRail>
                  </Box>
                  {canReset && <ResetButton {...resetProps} size="xs" flexShrink={0} iconOnly />}
                </Flex>
              ) : (
                <Box display={{ base: 'none', md: 'block' }} flex="1" minH="28px" />
              )}

              <Flex
                align="center"
                justify={{ base: 'space-between', md: 'flex-end' }}
                w={{ base: 'full', md: 'auto' }}
                gap={2.5}
                flexShrink={0}
              >
                {(showFilterBar || hasQuickFilter) && (
                  <Box
                    display={{ base: 'none', md: 'block' }}
                    h="16px"
                    w="1px"
                    bg="whiteAlpha.200"
                  />
                )}
                <HStack
                  gap={3}
                  flexShrink={0}
                  minH="28px"
                  w={{ base: 'full', md: 'auto' }}
                  justify={{ base: 'space-between', md: 'flex-end' }}
                >
                  <Box>{itemCount}</Box>
                  {editSwitch}
                </HStack>
              </Flex>
            </Flex>
          )}
          {!hasPanelMetaRow && hasQuickFilter && (
            <Flex
              pt={2}
              borderTopWidth="1px"
              borderColor="whiteAlpha.100"
              gap={2}
              align="center"
              justify="space-between"
            >
              <HStack gap={1.5} minW={0}>
                {quickFilterPill}
              </HStack>
              <ResetButton {...resetProps} size="xs" flexShrink={0} />
            </Flex>
          )}
        </VStack>
      </Box>

      {/* Below the panel when the list has no inline contexts bar */}
      {!hasPanelMetaRow && (
        <Flex justify="space-between" align="center" gap={2} flexWrap="wrap" px={1} minH="24px">
          <Box>{itemCount}</Box>
          {editSwitch}
        </Flex>
      )}
    </VStack>
  );
}

function ResetButton({
  iconOnly = false,
  ...props
}: ComponentProps<typeof Button> & { iconOnly?: boolean }) {
  const t = useTranslations();
  const label = t('General.reset');

  return (
    <Button
      variant="ghost"
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      {...props}
    >
      <Icon as={LuRotateCcw} boxSize={3} />
      {!iconOnly && <> {label}</>}
    </Button>
  );
}

/** Single-line horizontal scroll rail so chips never wrap onto a second line. */
function SingleLineChipRail({ children }: { children: ReactNode }) {
  return (
    <Flex
      gap={1.5}
      align="center"
      flexWrap="nowrap"
      overflowX="auto"
      w="100%"
      minW={0}
      css={{
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {children}
    </Flex>
  );
}
