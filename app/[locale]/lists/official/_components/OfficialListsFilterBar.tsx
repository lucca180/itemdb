'use client';

import { useState } from 'react';
import {
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Input,
  InputGroup,
  Menu,
  Popover,
  Portal,
  Text,
  VStack,
} from '@chakra-ui/react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  LuCheck,
  LuChevronDown,
  LuLayoutGrid,
  LuList,
  LuRotateCcw,
  LuSearch,
  LuTag,
  LuX,
} from 'react-icons/lu';
import {
  familyOfTag,
  OFFICIAL_FAMILIES,
  POPULAR_CATEGORY_CHIPS,
  UNCATEGORIZED_TAG,
  type OfficialFamilyId,
  type OfficialSortKey,
  type PrimaryTagGroup,
} from './officialListsData';

export type OfficialViewMode = 'cards' | 'compact';

export type OfficialFilterState = {
  familyId: OfficialFamilyId | 'all';
  selectedTag: string | null;
  onlyCurrent: boolean;
  sort: OfficialSortKey;
  view: OfficialViewMode;
};

export type OfficialFilterActions = {
  selectAll: () => void;
  selectCurrent: () => void;
  selectFamily: (id: OfficialFamilyId, source: 'popover' | 'categories-tab') => void;
  selectTag: (
    familyId: OfficialFamilyId,
    tag: string | null,
    source: 'popover' | 'chip' | 'categories-tab'
  ) => void;
  setSort: (sort: OfficialSortKey) => void;
  setView: (view: OfficialViewMode) => void;
  resetAll: () => void;
};

const triggerStyles = {
  size: 'sm' as const,
  variant: 'outline' as const,
  borderColor: 'whiteAlpha.200',
  bg: 'whiteAlpha.50',
  _hover: { bg: 'whiteAlpha.200' },
  minW: 0,
};

/** Explicit static translation map for `itemdb-intl` tree-shaking. */
export function useFamilyLabel() {
  const t = useTranslations();
  const labels: Record<OfficialFamilyId, string> = {
    events: t('Lists.officialHub-family-events'),
    daily: t('Lists.officialHub-family-daily'),
    collections: t('Lists.officialHub-family-collections'),
    games: t('Lists.officialHub-family-games'),
    nc: t('Lists.officialHub-family-nc'),
    other: t('Lists.officialHub-family-other'),
  };
  return (id: OfficialFamilyId) => labels[id];
}

export function useTagDisplayLabel() {
  const t = useTranslations();
  const uncat = t('Lists.officialHub-uncategorized');
  return (tag: string) => (tag === UNCATEGORIZED_TAG ? uncat : tag);
}

/** Searchable Popover category picker (grouped by 6 families, no dots, no guide badges). */
function SearchableCategoryPopover({
  state,
  actions,
  familyGroups,
  totalLists,
  currentActiveCount,
}: {
  state: OfficialFilterState;
  actions: OfficialFilterActions;
  familyGroups: Record<OfficialFamilyId, PrimaryTagGroup[]>;
  totalLists: number;
  currentActiveCount: number;
}) {
  const t = useTranslations();
  const familyLabel = useFamilyLabel();
  const tagLabel = useTagDisplayLabel();
  const [open, setOpen] = useState(false);
  const [catQuery, setCatQuery] = useState('');
  const q = catQuery.trim().toLowerCase();

  const currentActive = state.onlyCurrent || state.selectedTag !== null || state.familyId !== 'all';
  const currentLabel = state.onlyCurrent
    ? t('Lists.officialHub-happening-now')
    : state.selectedTag
      ? tagLabel(state.selectedTag)
      : state.familyId !== 'all'
        ? familyLabel(state.familyId)
        : t('Lists.officialHub-category-all');

  const closeAnd = (fn: () => void) => {
    fn();
    setOpen(false);
    setCatQuery('');
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(e) => {
        setOpen(e.open);
        if (!e.open) setCatQuery('');
      }}
      positioning={{ placement: 'bottom-start' }}
    >
      <Popover.Trigger asChild>
        <Button
          {...triggerStyles}
          flex={{ base: '1', sm: '0 0 auto' }}
          justifyContent="space-between"
          borderColor={currentActive ? 'blue.400' : 'whiteAlpha.200'}
          bg={currentActive ? 'rgba(66, 153, 225, 0.14)' : 'whiteAlpha.50'}
          px={{ base: 2.5, sm: 3 }}
          maxW={{ sm: '250px' }}
        >
          <HStack gap={1.5} minW={0}>
            <Icon
              as={LuTag}
              boxSize={3.5}
              color={currentActive ? 'blue.300' : 'gray.400'}
              flexShrink={0}
            />
            <Text
              as="span"
              color="gray.400"
              fontWeight="normal"
              display={{ base: 'none', sm: 'inline' }}
            >
              {t('Lists.officialHub-category-label')}
            </Text>
            <Text as="span" truncate>
              {currentLabel}
            </Text>
          </HStack>
          <Icon as={LuChevronDown} boxSize={3.5} color="whiteAlpha.700" flexShrink={0} />
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content
            bg="gray.800"
            borderColor="whiteAlpha.200"
            w={{ base: 'calc(100vw - 32px)', sm: '310px' }}
            maxW="310px"
            p={0}
          >
            <Box p={2.5} borderBottomWidth="1px" borderColor="whiteAlpha.150">
              <InputGroup
                startElement={<LuSearch size={13} />}
                endElement={
                  catQuery ? (
                    <Button
                      size="2xs"
                      variant="ghost"
                      aria-label={t('Lists.officialHub-clear')}
                      onClick={() => setCatQuery('')}
                    >
                      <LuX size={12} />
                    </Button>
                  ) : undefined
                }
              >
                <Input
                  size="xs"
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  placeholder={t('Lists.officialHub-filter-categories')}
                  bg="blackAlpha.400"
                  borderColor="whiteAlpha.200"
                />
              </InputGroup>
            </Box>

            <Box
              maxH={{ base: '240px', md: '340px' }}
              overflowY="auto"
              p={1.5}
              css={{ scrollbarWidth: 'thin', scrollbarColor: '#4A5568 transparent' }}
            >
              {!q && (
                <VStack align="stretch" gap={0.5} mb={1.5}>
                  <PopoverOption
                    active={!currentActive}
                    count={totalLists}
                    onClick={() => closeAnd(() => actions.selectAll())}
                  >
                    {t('Lists.officialHub-category-all-full')}
                  </PopoverOption>
                  {currentActiveCount > 0 && (
                    <PopoverOption
                      active={state.onlyCurrent}
                      count={currentActiveCount}
                      onClick={() => closeAnd(() => actions.selectCurrent())}
                    >
                      {t('Lists.officialHub-happening-now')}
                    </PopoverOption>
                  )}
                </VStack>
              )}

              {OFFICIAL_FAMILIES.map((f) => {
                const title = familyLabel(f.id);
                const familyMatch = !q || title.toLowerCase().includes(q);
                const tags = (familyGroups[f.id] ?? []).filter(
                  (entry) => familyMatch || tagLabel(entry.tag).toLowerCase().includes(q)
                );
                if (!tags.length) return null;

                return (
                  <Box key={f.id} mt={2}>
                    <Flex justify="space-between" align="center" px={2} mb={1}>
                      <Text
                        fontSize="2xs"
                        fontWeight="bold"
                        textTransform="uppercase"
                        letterSpacing="0.08em"
                        color="whiteAlpha.500"
                      >
                        {title}
                      </Text>
                      {!q && (
                        <Button
                          size="2xs"
                          variant="ghost"
                          color="blue.300"
                          h="20px"
                          px={1.5}
                          onClick={() => closeAnd(() => actions.selectFamily(f.id, 'popover'))}
                        >
                          {t('Lists.officialHub-all-in-family')}
                        </Button>
                      )}
                    </Flex>
                    <VStack align="stretch" gap={0.5}>
                      {tags.map((entry) => (
                        <PopoverOption
                          key={entry.tag}
                          active={state.selectedTag === entry.tag}
                          count={entry.count}
                          onClick={() =>
                            closeAnd(() => actions.selectTag(f.id, entry.tag, 'popover'))
                          }
                        >
                          {tagLabel(entry.tag)}
                        </PopoverOption>
                      ))}
                    </VStack>
                  </Box>
                );
              })}
            </Box>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

function PopoverOption({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const formatter = useFormatter();
  return (
    <Button
      size="xs"
      variant="ghost"
      justifyContent="space-between"
      px={2}
      bg={active ? 'whiteAlpha.150' : undefined}
      _hover={{ bg: 'blackAlpha.300' }}
      onClick={onClick}
    >
      <HStack gap={2} minW={0}>
        <Text truncate fontWeight={active ? 'bold' : 'normal'}>
          {children}
        </Text>
        {active && <Icon as={LuCheck} boxSize={3.5} color="blue.300" flexShrink={0} />}
      </HStack>
      {count !== undefined && (
        <Text fontSize="2xs" color="whiteAlpha.500" fontVariantNumeric="tabular-nums">
          {formatter.number(count)}
        </Text>
      )}
    </Button>
  );
}

/** 4-option Chakra Sort Menu: Newest (default), Oldest, A–Z, Z–A. */
function SortMenu({
  sort,
  onChange,
}: {
  sort: OfficialSortKey;
  onChange: (sort: OfficialSortKey) => void;
}) {
  const t = useTranslations();
  const labels: Record<OfficialSortKey, string> = {
    newest: t('Lists.officialHub-sort-newest'),
    oldest: t('Lists.officialHub-sort-oldest'),
    az: t('Lists.officialHub-sort-az'),
    za: t('Lists.officialHub-sort-za'),
  };

  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button
          {...triggerStyles}
          flex={{ base: '1', sm: '0 0 auto' }}
          justifyContent="space-between"
          px={{ base: 2.5, sm: 3 }}
        >
          <HStack gap={1.5} minW={0}>
            <Text
              as="span"
              color="gray.400"
              fontWeight="normal"
              display={{ base: 'none', md: 'inline' }}
            >
              {t('Lists.officialHub-sort-label')}
            </Text>
            <Text as="span" truncate>
              {labels[sort]}
            </Text>
          </HStack>
          <Icon as={LuChevronDown} boxSize={3.5} color="whiteAlpha.700" flexShrink={0} />
        </Button>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content bg="gray.800" borderColor="whiteAlpha.200" minW="175px">
            {(['newest', 'oldest', 'az', 'za'] as const).map((key) => {
              const isCurrent = sort === key;
              return (
                <Menu.Item
                  key={key}
                  value={key}
                  onClick={() => onChange(key)}
                  _hover={{ bg: 'blackAlpha.300' }}
                  _focus={{ bg: 'blackAlpha.300' }}
                  cursor="pointer"
                  justifyContent="space-between"
                >
                  <Text fontWeight={isCurrent ? 'bold' : 'normal'}>{labels[key]}</Text>
                  {isCurrent && <Icon as={LuCheck} boxSize={3.5} color="blue.300" />}
                </Menu.Item>
              );
            })}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

export function OfficialViewModeToggle({
  view,
  onChange,
}: {
  view: OfficialViewMode;
  onChange: (v: OfficialViewMode) => void;
}) {
  const t = useTranslations();
  return (
    <HStack
      gap={0.5}
      bg="blackAlpha.400"
      p={0.5}
      borderRadius="md"
      borderWidth="1px"
      borderColor="whiteAlpha.150"
      flexShrink={0}
    >
      <Button
        size="xs"
        variant={view === 'cards' ? 'subtle' : 'ghost'}
        aria-label={t('Lists.officialHub-view-cards')}
        onClick={() => onChange('cards')}
      >
        <LuLayoutGrid />
      </Button>
      <Button
        size="xs"
        variant={view === 'compact' ? 'subtle' : 'ghost'}
        aria-label={t('Lists.officialHub-view-compact')}
        onClick={() => onChange('compact')}
      >
        <LuList />
      </Button>
    </HStack>
  );
}

/**
 * Filter bar for the `All` tab:
 * - Desktop (`lg+`): 1 row — Searchable Category Popover + 4 popular chips + Sort + View toggle.
 * - Mobile (`base`): Row 1 = Category + Sort (50/50), Row 2 = single-line scrollable chips.
 */
export function OfficialListsFilterBar({
  state,
  actions,
  familyGroups,
  totalLists,
  currentActiveCount,
}: {
  state: OfficialFilterState;
  actions: OfficialFilterActions;
  familyGroups: Record<OfficialFamilyId, PrimaryTagGroup[]>;
  totalLists: number;
  currentActiveCount: number;
}) {
  const t = useTranslations();
  const hasFilter = state.onlyCurrent || state.selectedTag !== null || state.familyId !== 'all';

  // Lookup color/presence for the 4 popular chips from actual data.
  const allGroups = Object.values(familyGroups).flat();
  const findChip = (tag: string) =>
    allGroups.find((g) => g.tag.toLowerCase() === tag.toLowerCase()) ?? null;

  const togglePopularTag = (tag: string) => {
    if (state.selectedTag?.toLowerCase() === tag.toLowerCase()) {
      actions.resetAll();
      return;
    }
    const famId = familyOfTag(tag);
    actions.selectTag(famId, tag, 'chip');
  };

  const chips = (
    <>
      {POPULAR_CATEGORY_CHIPS.map((tag) => {
        const entry = findChip(tag);
        if (!entry) return null;
        const active = state.selectedTag?.toLowerCase() === entry.tag.toLowerCase();
        return (
          <Button
            key={entry.tag}
            size="xs"
            px={{ base: 2, sm: 2.5 }}
            flexShrink={0}
            variant={active ? 'solid' : 'subtle'}
            colorPalette={active ? 'blue' : 'gray'}
            onClick={() => togglePopularTag(entry.tag)}
          >
            <Box w="6px" h="6px" borderRadius="full" bg={entry.color} flexShrink={0} />
            {entry.tag}
          </Button>
        );
      })}
      {hasFilter && (
        <Button
          size="xs"
          px={2}
          flexShrink={0}
          variant="ghost"
          color="blue.300"
          onClick={actions.resetAll}
        >
          <LuRotateCcw /> {t('Lists.officialHub-clear')}
        </Button>
      )}
    </>
  );

  return (
    <Flex direction="column" gap={2} minW={0} w="full">
      <Flex justify="space-between" align="center" gap={2} minW={0} w="full">
        <Flex align="center" gap={2} flex="1" minW={0}>
          <SearchableCategoryPopover
            state={state}
            actions={actions}
            familyGroups={familyGroups}
            totalLists={totalLists}
            currentActiveCount={currentActiveCount}
          />

          <Box
            display={{ base: 'none', lg: 'block' }}
            w="1px"
            h="20px"
            bg="whiteAlpha.200"
            flexShrink={0}
          />

          <HStack gap={1.5} display={{ base: 'none', lg: 'flex' }} flexWrap="wrap" minW={0}>
            {chips}
          </HStack>
        </Flex>

        <Flex gap={1.5} flex={{ base: '1', sm: '0 0 auto' }} justify="flex-end" minW={0}>
          <SortMenu sort={state.sort} onChange={actions.setSort} />
          <Box display={{ base: 'none', sm: 'block' }}>
            <OfficialViewModeToggle view={state.view} onChange={actions.setView} />
          </Box>
        </Flex>
      </Flex>

      <Flex
        display={{ base: 'flex', lg: 'none' }}
        gap={1}
        align="center"
        overflowX="auto"
        w="full"
        minW={0}
        css={{ scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}
      >
        {chips}
      </Flex>
    </Flex>
  );
}
