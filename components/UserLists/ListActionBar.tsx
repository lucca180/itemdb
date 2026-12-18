'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Color from 'color';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Kbd,
  Menu,
  Popover,
  Portal,
  Separator,
  Switch,
  Text,
  VStack,
} from '@chakra-ui/react';
import { AiOutlineArrowUp } from 'react-icons/ai';
import { BiHelpCircle } from 'react-icons/bi';
import { BsFilter } from 'react-icons/bs';
import {
  LuChevronDown,
  LuEyeOff,
  LuLayers,
  LuPencil,
  LuRotateCcw,
  LuSearch,
  LuSlidersHorizontal,
  LuX,
} from 'react-icons/lu';
import type { ListContext, UserList } from '@types';
import { ChevronDownIcon } from '@utils/theme/chakraIcons';
import { dynamicListCan } from '@utils/utils';
import { isChecklist } from '@utils/list/dynamicListLabels';
import {
  LIST_QUICK_FILTER_META,
  type ListQuickFilterCounts,
  type ListQuickFilterPreset,
} from '@utils/list/listQuickFilters';
import type { ListQtyCount } from '@app/[locale]/lists/[username]/[list_id]/listPageStateHelpers';
import { CreateLinkedListButton } from '@components/DynamicLists/CreateLinkedList';
import { SelectItemsCheckbox } from '@components/Input/SelectItemsCheckbox';
import { ListContextFilterBar } from '@components/UserLists/Contexts/ListContextFilterBar';
import { LIST_QUICK_FILTER_ICONS } from '@components/UserLists/listQuickFilterIcons';
import A11yTooltip from '@components/Utils/Tooltip';

export type ListActionBarProps = {
  list: UserList;
  rgb: number[];
  isLoading: boolean;
  canEdit: boolean;
  isOwner: boolean;
  isLoggedIn: boolean;
  canSuggestItems: boolean;
  showGoalStep: boolean;
  isEdit: boolean;
  onToggleEdit: () => void;
  onOpenInsert: () => void;
  onOpenSuggest: () => void;
  // Item counts & selection
  qtyCount: ListQtyCount;
  itemSelect: number[];
  /** Every item of the current view is selected */
  allDisplayedSelected: boolean;
  onSelectCheckbox: (checkAll: boolean) => void;
  // Hidden/collected filter
  hiddenCount: number;
  onlyHidden: boolean;
  onToggleOnlyHidden: () => void;
  // Search, server filters, quick filters, sort
  searchQuery: string;
  onSearchChange: (query: string) => void;
  isServerFiltered: boolean;
  activeFilterCount: number;
  onOpenFilters: () => void;
  visibleQuickPresets: ListQuickFilterPreset[];
  quickFilterCounts: ListQuickFilterCounts | null;
  activeQuickPreset: ListQuickFilterPreset | null;
  onSelectQuickPreset: (preset: ListQuickFilterPreset | null) => void;
  onResetAllFilters: () => void;
  sortTypes: Record<string, string>;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onSortChange: (sortBy: string, sortDir: 'asc' | 'desc') => void;
  // Contexts
  contexts: ListContext[];
  filterableContexts: ListContext[];
  contextCountsById: Map<number, number>;
  filterTotalCount: number;
  showContextFilterBar: boolean;
  selectedContextId: number | null;
  onSelectContextFilter: (id: number | null) => void;
  onOpenContextsModal: (focusId: number | null, trackLabel?: 'button' | 'more-chip') => void;
  hasGroupingContexts: boolean;
  groupByContext: boolean;
  onToggleGroupByContext: (checked: boolean) => void;
  canManageContexts: boolean;
  onOpenContextsEditor: () => void;
};

type ListToolbarAccent = {
  solidBg: string;
  solidHoverBg: string;
  solidText: string;
  subtleBg: string;
  subtleHoverBg: string;
  subtleBorder: string;
  subtleText: string;
  subtleBadgeBg: string;
  subtleBadgeText: string;
  resetText: string;
};

/**
 * Normalizes a list's `colorHex` for dark-mode readability so very dark, neon,
 * or pastel list themes still produce crisp active states on toolbar controls.
 */
function buildListToolbarAccent(colorHex?: string | null): ListToolbarAccent {
  const rawHex = colorHex || '#4A5568';
  let parsed = Color('#4A5568');
  try {
    parsed = Color(rawHex);
  } catch {
    parsed = Color('#4A5568');
  }

  const hsl = parsed.hsl();
  const rawSat = hsl.saturationl();
  const rawLight = hsl.lightness();
  const normalizedSat = rawSat < 10 ? rawSat : Math.min(76, Math.max(38, rawSat));
  const normalizedLight = Math.min(62, Math.max(42, rawLight));
  const accent = Color.hsl(hsl.hue(), normalizedSat, normalizedLight);

  const isLight = accent.isLight();
  const solidText = isLight ? '#111827' : '#FFFFFF';
  const solidHoverBg = isLight ? accent.darken(0.08).hex() : accent.lighten(0.1).hex();
  const readableTint = Color.hsl(hsl.hue(), Math.min(82, normalizedSat), 78).hex();

  return {
    solidBg: accent.hex(),
    solidHoverBg,
    solidText,
    subtleBg: accent.alpha(0.22).rgb().string(),
    subtleHoverBg: accent.alpha(0.32).rgb().string(),
    subtleBorder: accent.alpha(0.58).rgb().string(),
    subtleText: readableTint,
    subtleBadgeBg: accent.hex(),
    subtleBadgeText: solidText,
    resetText: readableTint,
  };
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

/**
 * Collapsible search matching the `SearchList` UX (icon-only until focused or filled),
 * styled to match the 36px `outline` / `whiteAlpha.50` toolbar controls.
 * Preserves `F3` / `Ctrl+F` focus and `Escape` clear shortcuts.
 */
function CollapsibleListSearch({
  value,
  onChange,
  disabled,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  placeholder: string;
}) {
  const t = useTranslations();
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const captureKey = (e: KeyboardEvent) => {
      if (e.key === 'F3' || ((e.ctrlKey || e.metaKey) && e.key === 'f')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        e.preventDefault();
        onChangeRef.current('');
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', captureKey);
    return () => window.removeEventListener('keydown', captureKey);
  }, []);

  const expanded = focused || value.length > 0;

  return (
    <Flex
      align="center"
      h="36px"
      borderRadius="md"
      borderWidth="1px"
      borderColor={expanded ? 'whiteAlpha.400' : 'whiteAlpha.200'}
      bg={expanded ? 'blackAlpha.500' : 'whiteAlpha.50'}
      _hover={{ bg: expanded ? 'blackAlpha.500' : 'whiteAlpha.200' }}
      transition="width 0.22s ease, background 0.15s ease, border-color 0.15s ease"
      flex={expanded ? { base: '1 1 0%', md: '0 0 auto' } : '0 0 auto'}
      minW={expanded ? { base: '110px', md: 0 } : '36px'}
      w={expanded ? { base: 'auto', md: '190px', xl: '215px' } : '36px'}
      overflow="hidden"
    >
      <IconButton
        size="sm"
        h="34px"
        w="34px"
        minW="34px"
        variant="ghost"
        disabled={disabled}
        aria-label={placeholder}
        title={placeholder}
        onClick={() => inputRef.current?.focus()}
        flexShrink={0}
      >
        <Icon as={LuSearch} boxSize={3.5} color={expanded ? 'gray.200' : 'gray.300'} />
      </IconButton>

      <Input
        ref={inputRef}
        size="sm"
        h="34px"
        variant="flushed"
        border="0"
        outline="none"
        _focusVisible={{ outline: 'none', boxShadow: 'none' }}
        fontSize="xs"
        px={0}
        pr={value ? 0 : 2}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
      />

      {value && (
        <IconButton
          size="2xs"
          variant="ghost"
          aria-label={t('General.clear')}
          mr={1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <Icon as={LuX} boxSize={3} />
        </IconButton>
      )}
    </Flex>
  );
}

/** Uniform `size="sm"` sort menu matching the 36px height of Search, Filters, and View. */
function CompactListSort({
  sortTypes,
  sortBy,
  sortDir,
  onClick,
  disabled,
}: {
  sortTypes: Record<string, string>;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onClick: (sortBy: string, sortDir: 'asc' | 'desc') => void;
  disabled: boolean;
}) {
  const t = useTranslations();

  const handleSelect = (val: string) => {
    if (val === sortBy) {
      onClick(val, sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      onClick(val, sortDir);
    }
  };

  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          size="sm"
          disabled={disabled}
          variant="outline"
          borderColor="whiteAlpha.200"
          bg="whiteAlpha.50"
          _hover={{ bg: 'whiteAlpha.200' }}
          flexShrink={{ base: 1, md: 0 }}
          minW={0}
          px={{ base: 2.5, xl: 3 }}
        >
          <Text
            as="span"
            color="gray.400"
            fontWeight="normal"
            display={{ base: 'none', xl: 'inline' }}
          >
            {t('General.sort-by')}:
          </Text>
          <Text as="span" truncate>
            {t('SortTypes.' + (sortTypes[sortBy] ?? 'name'))}
          </Text>
          <ChevronDownIcon />
        </Button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content bg="gray.800" borderColor="whiteAlpha.200">
            {Object.entries(sortTypes).map(([key, val]) => (
              <Menu.Item
                key={key}
                value={key}
                onClick={() => handleSelect(key)}
                _hover={{ bg: 'blackAlpha.300' }}
                _focus={{ bg: 'blackAlpha.300' }}
                cursor="pointer"
                justifyContent="space-between"
              >
                <Box flex="1">{t('SortTypes.' + val)}</Box>
                {key === sortBy && (
                  <AiOutlineArrowUp
                    style={{
                      marginLeft: 'auto',
                      transform: sortDir === 'desc' ? 'rotate(180deg)' : undefined,
                    }}
                  />
                )}
              </Menu.Item>
            ))}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

export function ListActionBar(props: ListActionBarProps) {
  const {
    list,
    rgb,
    isLoading,
    canEdit,
    isOwner,
    isLoggedIn,
    canSuggestItems,
    showGoalStep,
    isEdit,
    onToggleEdit,
    onOpenInsert,
    onOpenSuggest,
    qtyCount,
    itemSelect,
    allDisplayedSelected,
    onSelectCheckbox,
    hiddenCount,
    onlyHidden,
    onToggleOnlyHidden,
    searchQuery,
    onSearchChange,
    isServerFiltered,
    activeFilterCount,
    onOpenFilters,
    visibleQuickPresets,
    quickFilterCounts,
    activeQuickPreset,
    onSelectQuickPreset,
    onResetAllFilters,
    sortTypes,
    sortBy,
    sortDir,
    onSortChange,
    contexts,
    filterableContexts,
    contextCountsById,
    filterTotalCount,
    showContextFilterBar,
    selectedContextId,
    onSelectContextFilter,
    onOpenContextsModal,
    hasGroupingContexts,
    groupByContext,
    onToggleGroupByContext,
    canManageContexts,
    onOpenContextsEditor,
  } = props;

  const t = useTranslations();
  const [filtersPopoverOpen, setFiltersPopoverOpen] = useState(false);

  const accent = buildListToolbarAccent(list.colorHex);
  const allChipActiveStyle = {
    bg: accent.solidBg,
    hoverBg: accent.solidHoverBg,
    color: accent.solidText,
    borderColor: accent.solidBg,
  };

  const hasQuickPresets = visibleQuickPresets.length > 0;
  const isFiltersActive = isServerFiltered || activeQuickPreset !== null;
  const filterBadgeCount = activeFilterCount + (activeQuickPreset ? 1 : 0);
  const hasAnyActiveFilter =
    isServerFiltered ||
    activeQuickPreset !== null ||
    selectedContextId !== null ||
    !!searchQuery.trim();

  const canAddItems = canEdit && dynamicListCan(list, 'add');
  const canCreateChecklist = isOwner || list.official || list.canBeLinked;
  const hasLeftActions = isEdit || canAddItems || canSuggestItems || canCreateChecklist;

  // Keep `Showing` + `Edit Mode` anchored in the panel's 2nd row across Edit Mode toggles
  // whenever the list uses the inline context filter bar (has filterable contexts and isn't grouped).
  const usePanelMetaRow =
    (!groupByContext || !hasGroupingContexts) && filterableContexts.length > 0;

  const canToggleOnlyHidden = canEdit && (hiddenCount > 0 || onlyHidden);
  const showContextsModalButton =
    contexts.length > 0 && (!showContextFilterBar || filterableContexts.length < contexts.length);
  const showViewMenu =
    canToggleOnlyHidden ||
    (!isEdit && hasGroupingContexts) ||
    canManageContexts ||
    showContextsModalButton;

  // Do not mark View active when `groupByContext` is enabled by default on the list.
  const activeViewFlags =
    (canToggleOnlyHidden && onlyHidden ? 1 : 0) +
    (!isEdit && hasGroupingContexts && groupByContext && !list.groupByContext ? 1 : 0);
  const isViewActive = activeViewFlags > 0;

  const displayedQty = onlyHidden ? qtyCount.totalQty : qtyCount.visibleQty;
  const onlyHiddenLabel = t(isChecklist(list) ? 'Lists.only-collected' : 'Lists.only-hidden');

  const handleOnlyHiddenChange = ({ checked }: { checked: boolean }) => {
    window.umami?.track('list-only-hidden', { label: checked ? 'on' : 'off' });
    onToggleOnlyHidden();
  };

  const handleGroupByContextChange = ({ checked }: { checked: boolean }) => {
    onToggleGroupByContext(checked);
  };

  const editModeSwitch = canEdit && (
    <Switch.Root
      size="sm"
      colorPalette="blue"
      checked={isEdit}
      onCheckedChange={onToggleEdit}
      display="flex"
      alignItems="center"
      disabled={isLoading}
    >
      <Switch.HiddenInput />
      <Switch.Label mb="0" color="gray.300" fontSize="xs" whiteSpace="nowrap">
        {t('General.edit-mode')}
      </Switch.Label>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
    </Switch.Root>
  );

  const itemCountNode = !isEdit && (
    <HStack gap={1}>
      <Text as="div" color="gray.300" fontSize="xs" whiteSpace="nowrap">
        {t('Lists.itemcount-items', { itemCount: displayedQty })}
      </Text>
      <A11yTooltip
        position="right"
        label={t.rich('Lists.itemcount-info-tooltip', {
          br: () => <br />,
          unique: qtyCount.visible,
          hidden: qtyCount.hidden,
          total: qtyCount.totalQty,
        })}
      >
        <IconButton aria-label="Item Count Info" size="2xs" variant="ghost">
          <BiHelpCircle />
        </IconButton>
      </A11yTooltip>
      {!usePanelMetaRow && activeQuickPreset === null && hasAnyActiveFilter && (
        <Button
          size="2xs"
          variant="ghost"
          color={accent.resetText}
          ml={1}
          disabled={isLoading}
          onClick={onResetAllFilters}
        >
          <Icon as={LuRotateCcw} boxSize={3} /> {t('General.reset')}
        </Button>
      )}
    </HStack>
  );

  const activeQuickPill = activeQuickPreset && (
    <Button
      size="2xs"
      h="24px"
      flexShrink={0}
      borderRadius="full"
      colorPalette={LIST_QUICK_FILTER_META[activeQuickPreset].colorPalette}
      disabled={isLoading}
      onClick={() => {
        window.umami?.track('list-quick-filter', {
          preset: activeQuickPreset,
          action: 'clear',
          source: 'toolbar',
        });
        onSelectQuickPreset(null);
      }}
    >
      <Icon as={LIST_QUICK_FILTER_ICONS[activeQuickPreset]} boxSize={3} />
      {t(LIST_QUICK_FILTER_META[activeQuickPreset].fullLabelKey)}
      <Icon as={LuX} boxSize={3} />
    </Button>
  );

  return (
    <VStack align="stretch" gap={2}>
      {/* --- Cohesive Action & Explore Panel --- */}
      <Box
        borderRadius="xl"
        bg="blackAlpha.400"
        borderWidth="1px"
        borderColor="whiteAlpha.200"
        p={2.5}
      >
        <VStack align="stretch" gap={2}>
          {/* Primary row: List management actions (left) + Collapsible Search, Filters, View, Sort (right) */}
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
                {!isEdit ? (
                  <>
                    {canAddItems && (
                      <Button size="sm" onClick={onOpenInsert} loading={isLoading}>
                        {t('Lists.add-items')}{' '}
                        <Kbd ml={2} fontSize="xs" display={{ base: 'none', md: 'inline' }}>
                          A
                        </Kbd>
                      </Button>
                    )}
                    {canSuggestItems && (
                      <Button
                        size="sm"
                        onClick={onOpenSuggest}
                        loading={isLoading}
                        variant="ghost"
                        colorPalette="red"
                        data-umami-event="suggest-missing-item"
                        data-umami-event-auth={isLoggedIn ? 'logged-in' : 'logged-out'}
                      >
                        {t('Lists.suggest-missing-item')}
                      </Button>
                    )}
                    {canCreateChecklist && (
                      <CreateLinkedListButton
                        list={list}
                        isLoading={isLoading}
                        showGoalStep={showGoalStep}
                      />
                    )}
                  </>
                ) : (
                  <Flex
                    align="center"
                    h="36px"
                    px={2.5}
                    bg={`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]},.35)`}
                    borderRadius="md"
                  >
                    <SelectItemsCheckbox
                      checked={itemSelect}
                      allChecked={allDisplayedSelected}
                      onClick={onSelectCheckbox}
                    />
                  </Flex>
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
              <CollapsibleListSearch
                value={searchQuery}
                onChange={onSearchChange}
                disabled={isLoading}
                placeholder={t('Lists.toolbar-search-placeholder')}
              />

              {hasQuickPresets ? (
                <Popover.Root
                  open={filtersPopoverOpen}
                  onOpenChange={({ open }) => setFiltersPopoverOpen(open)}
                  positioning={{ placement: 'bottom-end' }}
                >
                  <Popover.Trigger asChild>
                    <Button
                      size="sm"
                      loading={isLoading}
                      title={t('Search.search-filters')}
                      aria-label={t('Search.search-filters')}
                      px={{ base: 2, lg: 3 }}
                      variant="outline"
                      colorPalette="gray"
                      borderColor={isFiltersActive ? accent.subtleBorder : 'whiteAlpha.200'}
                      bg={isFiltersActive ? accent.subtleBg : 'whiteAlpha.50'}
                      color={isFiltersActive ? accent.subtleText : undefined}
                      _hover={{ bg: isFiltersActive ? accent.subtleHoverBg : 'whiteAlpha.200' }}
                    >
                      <BsFilter />
                      <Text as="span" display={{ base: 'none', lg: 'inline' }}>
                        {t('Lists.toolbar-filters')}
                      </Text>
                      {filterBadgeCount > 0 && (
                        <Badge
                          size="xs"
                          variant="solid"
                          bg={accent.subtleBadgeBg}
                          color={accent.subtleBadgeText}
                        >
                          {filterBadgeCount}
                        </Badge>
                      )}
                      <Icon as={LuChevronDown} boxSize={3} />
                    </Button>
                  </Popover.Trigger>
                  <Portal>
                    <Popover.Positioner>
                      <Popover.Content bg="gray.800" borderColor="whiteAlpha.200" w="285px">
                        <Popover.Body p={3}>
                          <VStack align="stretch" gap={2.5}>
                            <HStack justify="space-between">
                              <Text
                                fontSize="2xs"
                                fontWeight="bold"
                                textTransform="uppercase"
                                color="gray.400"
                              >
                                {t('Lists.quick-filters')}
                              </Text>
                              {activeQuickPreset && (
                                <Button
                                  size="2xs"
                                  variant="ghost"
                                  onClick={() => {
                                    window.umami?.track('list-quick-filter', {
                                      preset: activeQuickPreset,
                                      action: 'clear',
                                      source: 'toolbar',
                                    });
                                    onSelectQuickPreset(null);
                                  }}
                                >
                                  {t('General.reset')}
                                </Button>
                              )}
                            </HStack>

                            <Flex gap={1.5} flexWrap="wrap">
                              {visibleQuickPresets.map((preset) => {
                                const meta = LIST_QUICK_FILTER_META[preset];
                                const count = quickFilterCounts?.[preset];
                                const active = activeQuickPreset === preset;
                                return (
                                  <Button
                                    key={preset}
                                    size="xs"
                                    h="28px"
                                    px={2.5}
                                    flexShrink={0}
                                    borderRadius="full"
                                    disabled={isLoading}
                                    variant={active ? 'solid' : 'outline'}
                                    colorPalette={active ? meta.colorPalette : 'gray'}
                                    borderColor={active ? undefined : 'whiteAlpha.200'}
                                    bg={active ? undefined : 'whiteAlpha.50'}
                                    _hover={active ? undefined : { bg: 'whiteAlpha.200' }}
                                    aria-pressed={active}
                                    onClick={() => {
                                      const next = active ? null : preset;
                                      window.umami?.track('list-quick-filter', {
                                        preset,
                                        action: next ? 'apply' : 'clear',
                                        source: 'toolbar',
                                      });
                                      onSelectQuickPreset(next);
                                    }}
                                  >
                                    <Icon as={LIST_QUICK_FILTER_ICONS[preset]} boxSize={3} />
                                    <Text as="span">{t(meta.shortLabelKey)}</Text>
                                    {typeof count === 'number' && (
                                      <Text as="span" opacity={0.65} fontSize="2xs">
                                        {count}
                                      </Text>
                                    )}
                                  </Button>
                                );
                              })}
                            </Flex>

                            <Separator borderColor="whiteAlpha.200" />

                            <Button
                              size="xs"
                              variant="ghost"
                              justifyContent="flex-start"
                              onClick={() => {
                                setFiltersPopoverOpen(false);
                                onOpenFilters();
                              }}
                            >
                              <BsFilter />
                              {t('Lists.toolbar-advanced-filters')}
                              {activeFilterCount > 0 && (
                                <Badge
                                  size="xs"
                                  variant="solid"
                                  ml="auto"
                                  bg={accent.subtleBadgeBg}
                                  color={accent.subtleBadgeText}
                                >
                                  {activeFilterCount}
                                </Badge>
                              )}
                            </Button>
                          </VStack>
                        </Popover.Body>
                      </Popover.Content>
                    </Popover.Positioner>
                  </Portal>
                </Popover.Root>
              ) : (
                <Button
                  size="sm"
                  loading={isLoading}
                  title={t('Search.search-filters')}
                  aria-label={t('Search.search-filters')}
                  px={{ base: 2, lg: 3 }}
                  variant="outline"
                  colorPalette="gray"
                  borderColor={isFiltersActive ? accent.subtleBorder : 'whiteAlpha.200'}
                  bg={isFiltersActive ? accent.subtleBg : 'whiteAlpha.50'}
                  color={isFiltersActive ? accent.subtleText : undefined}
                  _hover={{ bg: isFiltersActive ? accent.subtleHoverBg : 'whiteAlpha.200' }}
                  onClick={onOpenFilters}
                >
                  <BsFilter />
                  <Text as="span" display={{ base: 'none', lg: 'inline' }}>
                    {t('Lists.toolbar-filters')}
                  </Text>
                  {filterBadgeCount > 0 && (
                    <Badge
                      size="xs"
                      variant="solid"
                      bg={accent.subtleBadgeBg}
                      color={accent.subtleBadgeText}
                    >
                      {filterBadgeCount}
                    </Badge>
                  )}
                </Button>
              )}

              {showViewMenu && (
                <Popover.Root
                  positioning={{ placement: 'bottom-end' }}
                  onOpenChange={({ open }) => {
                    if (open) {
                      window.umami?.track('list-view-menu-open', {
                        hasContexts: contexts.length > 0,
                        canEdit,
                      });
                    }
                  }}
                >
                  <Popover.Trigger asChild>
                    <Button
                      size="sm"
                      title={t('Lists.toolbar-view')}
                      aria-label={t('Lists.toolbar-view')}
                      px={{ base: 2, xl: 3 }}
                      variant="outline"
                      colorPalette="gray"
                      borderColor={isViewActive ? accent.subtleBorder : 'whiteAlpha.200'}
                      bg={isViewActive ? accent.subtleBg : 'whiteAlpha.50'}
                      color={isViewActive ? accent.subtleText : undefined}
                      _hover={{ bg: isViewActive ? accent.subtleHoverBg : 'whiteAlpha.200' }}
                    >
                      <Icon as={LuSlidersHorizontal} boxSize={3.5} />
                      <Text as="span" display={{ base: 'none', xl: 'inline' }}>
                        {t('Lists.toolbar-view')}
                      </Text>
                      {isViewActive && (
                        <Badge
                          size="xs"
                          variant="solid"
                          bg={accent.subtleBadgeBg}
                          color={accent.subtleBadgeText}
                        >
                          {activeViewFlags}
                        </Badge>
                      )}
                    </Button>
                  </Popover.Trigger>
                  <Portal>
                    <Popover.Positioner>
                      <Popover.Content bg="gray.800" borderColor="whiteAlpha.200" w="245px">
                        <Popover.Body p={3}>
                          <VStack align="stretch" gap={2.5}>
                            <Text
                              fontSize="2xs"
                              fontWeight="bold"
                              textTransform="uppercase"
                              color="gray.400"
                            >
                              {t('Lists.toolbar-view-options')}
                            </Text>

                            {canToggleOnlyHidden && (
                              <Switch.Root
                                size="sm"
                                colorPalette="teal"
                                checked={onlyHidden}
                                disabled={isLoading}
                                onCheckedChange={handleOnlyHiddenChange}
                                display="flex"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Switch.HiddenInput />
                                <Switch.Label
                                  fontSize="xs"
                                  color="gray.200"
                                  display="flex"
                                  alignItems="center"
                                  gap={1.5}
                                >
                                  <Icon as={LuEyeOff} boxSize={3} /> {onlyHiddenLabel}
                                </Switch.Label>
                                <Switch.Control>
                                  <Switch.Thumb />
                                </Switch.Control>
                              </Switch.Root>
                            )}

                            {!isEdit && hasGroupingContexts && (
                              <Switch.Root
                                size="sm"
                                colorPalette="teal"
                                checked={groupByContext}
                                onCheckedChange={handleGroupByContextChange}
                                display="flex"
                                justifyContent="space-between"
                                alignItems="center"
                              >
                                <Switch.HiddenInput />
                                <Switch.Label
                                  fontSize="xs"
                                  color="gray.200"
                                  display="flex"
                                  alignItems="center"
                                  gap={1.5}
                                >
                                  <Icon as={LuLayers} boxSize={3} /> {t('Lists.contexts-group-by')}
                                </Switch.Label>
                                <Switch.Control>
                                  <Switch.Thumb />
                                </Switch.Control>
                              </Switch.Root>
                            )}

                            {(showContextsModalButton || canManageContexts) && (
                              <>
                                {(canToggleOnlyHidden || (!isEdit && hasGroupingContexts)) && (
                                  <Separator borderColor="whiteAlpha.200" />
                                )}
                                {showContextsModalButton && (
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    justifyContent="flex-start"
                                    color="gray.200"
                                    onClick={() => onOpenContextsModal(null, 'button')}
                                  >
                                    <Icon as={LuLayers} boxSize={3} />{' '}
                                    {t('Lists.contexts-button', { count: contexts.length })}
                                  </Button>
                                )}
                                {canManageContexts && (
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    justifyContent="flex-start"
                                    color="gray.300"
                                    loading={isLoading}
                                    onClick={onOpenContextsEditor}
                                  >
                                    <Icon as={LuPencil} boxSize={3} /> {t('Lists.contexts-manage')}
                                  </Button>
                                )}
                              </>
                            )}
                          </VStack>
                        </Popover.Body>
                      </Popover.Content>
                    </Popover.Positioner>
                  </Portal>
                </Popover.Root>
              )}

              <CompactListSort
                sortTypes={sortTypes}
                sortBy={sortBy}
                sortDir={sortDir}
                onClick={onSortChange}
                disabled={isLoading}
              />
            </HStack>
          </Flex>

          {/* Secondary row INSIDE the panel:
              - Lists with inline contexts (`usePanelMetaRow`): keeps the row mounted even in Edit Mode
                so `Edit Mode` never jumps when toggled.
              - Lists without inline contexts: shown only when a Quick Filter pill is active. */}
          {usePanelMetaRow ? (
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
              {showContextFilterBar || activeQuickPreset !== null || hasAnyActiveFilter ? (
                <Flex flex="1" minW={0} minH="28px" align="center" gap={2}>
                  <Box minW={0} flex="1 1 auto">
                    <SingleLineChipRail>
                      {showContextFilterBar && (
                        <ListContextFilterBar
                          nowrap
                          contexts={filterableContexts}
                          countsById={contextCountsById}
                          totalCount={filterTotalCount}
                          selectedContextId={selectedContextId}
                          onSelect={onSelectContextFilter}
                          onSeeAll={(id) => onOpenContextsModal(id)}
                          onOpenModal={() => onOpenContextsModal(null, 'more-chip')}
                          allActiveStyle={allChipActiveStyle}
                        />
                      )}
                      {activeQuickPill}
                    </SingleLineChipRail>
                  </Box>

                  {hasAnyActiveFilter && (
                    <Button
                      size="xs"
                      variant="ghost"
                      color={accent.resetText}
                      flexShrink={0}
                      disabled={isLoading}
                      aria-label={t('General.reset')}
                      title={t('General.reset')}
                      onClick={onResetAllFilters}
                    >
                      <Icon as={LuRotateCcw} boxSize={3} />
                    </Button>
                  )}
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
                {(showContextFilterBar || activeQuickPreset !== null) && (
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
                  <Box>{itemCountNode}</Box>
                  {editModeSwitch}
                </HStack>
              </Flex>
            </Flex>
          ) : (
            activeQuickPreset !== null && (
              <Flex
                pt={2}
                borderTopWidth="1px"
                borderColor="whiteAlpha.100"
                gap={2}
                align="center"
                justify="space-between"
              >
                <HStack gap={1.5} minW={0}>
                  {activeQuickPill}
                </HStack>

                {hasAnyActiveFilter && (
                  <Button
                    size="xs"
                    variant="ghost"
                    color={accent.resetText}
                    flexShrink={0}
                    disabled={isLoading}
                    onClick={onResetAllFilters}
                  >
                    <Icon as={LuRotateCcw} boxSize={3} /> {t('General.reset')}
                  </Button>
                )}
              </Flex>
            )
          )}
        </VStack>
      </Box>

      {/* --- Meta row BELOW the panel when the list has no inline contexts bar --- */}
      {!usePanelMetaRow && (
        <Flex justify="space-between" align="center" gap={2} flexWrap="wrap" px={1} minH="24px">
          <Box>{itemCountNode}</Box>
          {editModeSwitch}
        </Flex>
      )}
    </VStack>
  );
}
