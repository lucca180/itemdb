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
  LuLayers,
  LuLayoutGrid,
  LuList,
  LuRotateCcw,
  LuSearch,
  LuTag,
  LuX,
} from 'react-icons/lu';
import {
  NO_FILTER,
  POPULAR_FILTERS,
  UNCATEGORIZED,
  type NameCount,
  type OfficialFilter,
  OFFICIAL_SORT_KEYS,
  type OfficialSortKey,
} from './officialListsData';

export type OfficialViewMode = 'cards' | 'compact';

export type OfficialFilterSource = 'popover' | 'chip' | 'categories-tab';

export type OfficialFilterActions = {
  /** Drops the label when the new category has no list with it. */
  apply: (filter: OfficialFilter, source: OfficialFilterSource) => void;
  setSort: (sort: OfficialSortKey) => void;
  setView: (view: OfficialViewMode) => void;
  reset: () => void;
};

/** Most used labels of the current lists shown as chips. */
const LABEL_CHIPS = 6;

const triggerStyles = {
  size: 'sm' as const,
  variant: 'outline' as const,
  borderColor: 'whiteAlpha.200',
  bg: 'whiteAlpha.50',
  _hover: { bg: 'whiteAlpha.200' },
  justifyContent: 'space-between',
  minW: 0,
  px: { base: 2.5, sm: 3 },
};

/** Categories and labels are Neopets names, so only "Uncategorized" is translated. */
export function useOfficialNameLabel() {
  const t = useTranslations();
  const uncategorized = t('Lists.officialHub-uncategorized');
  return (name: string) => (name === UNCATEGORIZED ? uncategorized : name);
}

/** Searchable popover for one flat list of options (categories or labels). */
function OptionPicker({
  icon,
  title,
  searchLabel,
  value,
  total,
  options,
  extra,
  onSelect,
}: {
  icon: React.ElementType;
  title: string;
  searchLabel: string;
  value: string | null;
  total: number;
  options: NameCount[];
  /** Option outside the list, right below "All". */
  extra?: NameCount & { onSelect: () => void };
  onSelect: (name: string | null) => void;
}) {
  const t = useTranslations();
  const nameLabel = useOfficialNameLabel();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = options.filter((o) => nameLabel(o.name).toLowerCase().includes(q));
  const all = t('Lists.officialHub-category-all');

  const closeAnd = (fn: () => void) => {
    fn();
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(e) => {
        setOpen(e.open);
        if (!e.open) setQuery('');
      }}
      positioning={{ placement: 'bottom-start' }}
    >
      <Popover.Trigger asChild>
        <Button
          {...triggerStyles}
          flex={{ base: '1', md: '0 1 auto' }}
          maxW={{ md: '270px' }}
          borderColor={value ? 'blue.400' : 'whiteAlpha.200'}
          bg={value ? 'rgba(66, 153, 225, 0.14)' : 'whiteAlpha.50'}
        >
          <HStack gap={1.5} minW={0}>
            <Icon as={icon} boxSize={3.5} color={value ? 'blue.300' : 'gray.400'} flexShrink={0} />
            <Text
              as="span"
              color="gray.400"
              fontWeight="normal"
              display={{ base: value ? 'none' : 'inline', sm: 'inline' }}
            >
              {title}
            </Text>
            <Text as="span" truncate display={{ base: value ? 'inline' : 'none', sm: 'inline' }}>
              {value ? nameLabel(value) : all}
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
            w={{ base: 'calc(100vw - 32px)', sm: '290px' }}
            maxW="290px"
            p={0}
          >
            <Box p={2.5} borderBottomWidth="1px" borderColor="whiteAlpha.150">
              <InputGroup
                startElement={<LuSearch size={13} />}
                endElement={
                  query ? (
                    <Button
                      size="2xs"
                      variant="ghost"
                      aria-label={t('Lists.officialHub-clear')}
                      onClick={() => setQuery('')}
                    >
                      <LuX size={12} />
                    </Button>
                  ) : undefined
                }
              >
                <Input
                  size="xs"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchLabel}
                  aria-label={searchLabel}
                  bg="blackAlpha.400"
                  borderColor="whiteAlpha.200"
                />
              </InputGroup>
            </Box>
            <VStack
              align="stretch"
              gap={0.5}
              maxH={{ base: '240px', md: '340px' }}
              overflowY="auto"
              p={1.5}
              css={{ scrollbarWidth: 'thin', scrollbarColor: '#4A5568 transparent' }}
            >
              {!q && (
                <OfficialNameOption
                  name={all}
                  count={total}
                  active={!value}
                  onClick={() => closeAnd(() => onSelect(null))}
                />
              )}
              {!q && extra && (
                <OfficialNameOption
                  name={extra.name}
                  count={extra.count}
                  active={value === extra.name}
                  onClick={() => closeAnd(extra.onSelect)}
                />
              )}
              {shown.map((o) => (
                <OfficialNameOption
                  key={o.name}
                  name={nameLabel(o.name)}
                  count={o.count}
                  active={value === o.name}
                  onClick={() => closeAnd(() => onSelect(o.name))}
                />
              ))}
              {!shown.length && (
                <Text fontSize="xs" color="whiteAlpha.600" p={2}>
                  {t('Lists.officialHub-no-options')}
                </Text>
              )}
            </VStack>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/** Row with a category or label and its list count. */
export function OfficialNameOption({
  name,
  count,
  active = false,
  onClick,
}: NameCount & { active?: boolean; onClick: () => void }) {
  const formatter = useFormatter();
  return (
    <Button
      size="xs"
      variant="ghost"
      justifyContent="space-between"
      px={2}
      flexShrink={0}
      bg={active ? 'whiteAlpha.150' : undefined}
      _hover={{ bg: 'blackAlpha.300' }}
      onClick={onClick}
    >
      <HStack gap={2} minW={0}>
        <Text truncate fontWeight={active ? 'bold' : 'normal'}>
          {name}
        </Text>
        {active && <Icon as={LuCheck} boxSize={3.5} color="blue.300" flexShrink={0} />}
      </HStack>
      <Text fontSize="2xs" color="whiteAlpha.500" fontVariantNumeric="tabular-nums">
        {formatter.number(count)}
      </Text>
    </Button>
  );
}

/** Sort menu; the initial option comes from `getDefaultSort`. */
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
    updated: t('Lists.officialHub-sort-updated'),
    oldest: t('Lists.officialHub-sort-oldest'),
    az: t('Lists.officialHub-sort-az'),
    za: t('Lists.officialHub-sort-za'),
  };

  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button {...triggerStyles}>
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
            {OFFICIAL_SORT_KEYS.map((key) => {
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
 * Filter bar for the `All` tab: Category and Label pickers, sort and view, then a row of chips
 * (popular filters while nothing is selected, else the most used labels of the current lists).
 */
export function OfficialListsFilterBar({
  filter,
  sort,
  view,
  actions,
  categories,
  labels,
  totalLists,
  poolCount,
  currentCount,
}: {
  filter: OfficialFilter;
  sort: OfficialSortKey;
  view: OfficialViewMode;
  actions: OfficialFilterActions;
  categories: NameCount[];
  /** Labels among the lists of the selected category. */
  labels: NameCount[];
  totalLists: number;
  /** Lists of the selected category, before the label filter. */
  poolCount: number;
  currentCount: number;
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const { category, label, onlyCurrent } = filter;
  const hasFilter = onlyCurrent || !!category || !!label;
  const happeningNow = t('Lists.officialHub-happening-now');

  // The selected label stays as a chip even when it is not among the most used ones.
  const topLabels = labels.slice(0, LABEL_CHIPS);
  const selected = labels.find((entry) => entry.name === label);
  const labelChips =
    selected && !topLabels.includes(selected) ? [selected, ...topLabels] : topLabels;

  return (
    <Flex direction="column" gap={2} minW={0} w="full">
      <Flex justify="space-between" gap={2} flexWrap="wrap" minW={0}>
        <Flex gap={2} flex={{ base: '1 1 100%', md: '0 1 auto' }} minW={0}>
          <OptionPicker
            icon={LuLayers}
            title={t('Lists.officialHub-category-label')}
            searchLabel={t('Lists.officialHub-filter-categories')}
            value={onlyCurrent ? happeningNow : category}
            total={totalLists}
            options={categories}
            extra={
              currentCount > 0
                ? {
                    name: happeningNow,
                    count: currentCount,
                    onSelect: () =>
                      actions.apply({ ...NO_FILTER, onlyCurrent: true, label }, 'popover'),
                  }
                : undefined
            }
            onSelect={(name) => actions.apply({ ...NO_FILTER, category: name, label }, 'popover')}
          />
          <OptionPicker
            icon={LuTag}
            title={t('Lists.officialHub-label-label')}
            searchLabel={t('Lists.officialHub-filter-labels')}
            value={label}
            total={poolCount}
            options={labels}
            onSelect={(name) => actions.apply({ ...filter, label: name }, 'popover')}
          />
        </Flex>
        <HStack gap={1.5} ml="auto">
          <SortMenu sort={sort} onChange={actions.setSort} />
          <OfficialViewModeToggle view={view} onChange={actions.setView} />
        </HStack>
      </Flex>

      <Flex gap={1.5} align="center" flexWrap="wrap">
        {!hasFilter &&
          POPULAR_FILTERS.map((popular) => (
            <Button
              key={popular.name}
              size="xs"
              variant="subtle"
              onClick={() => actions.apply(popular.filter, 'chip')}
            >
              {popular.name}
            </Button>
          ))}
        {hasFilter &&
          labelChips.map((entry) => {
            const active = label === entry.name;
            return (
              <Button
                key={entry.name}
                size="xs"
                variant={active ? 'solid' : 'subtle'}
                colorPalette={active ? 'blue' : 'gray'}
                aria-pressed={active}
                onClick={() =>
                  actions.apply({ ...filter, label: active ? null : entry.name }, 'chip')
                }
              >
                {entry.name}
                <Text as="span" opacity={0.6} fontVariantNumeric="tabular-nums">
                  {formatter.number(entry.count)}
                </Text>
              </Button>
            );
          })}
        {hasFilter && (
          <Button size="xs" variant="ghost" color="blue.300" onClick={actions.reset}>
            <LuRotateCcw /> {t('Lists.officialHub-clear')}
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
