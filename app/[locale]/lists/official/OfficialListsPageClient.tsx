'use client';

import { Suspense, use, useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Image as ChakraImg,
  Link,
  Input,
  InputGroup,
  SimpleGrid,
  Skeleton,
  Text,
  useBreakpointValue,
  useDisclosure,
} from '@chakra-ui/react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { ViewportList } from 'react-viewport-list';
import {
  LuArrowRight,
  LuBookOpen,
  LuFlame,
  LuList,
  LuSearch,
  LuSparkles,
  LuX,
} from 'react-icons/lu';
import type { UserList } from '@types';
import { useAuth } from '@utils/auth';
import { useRouter } from '@i18n/navigation';
import MainLink from '@components/Utils/MainLink';
import Image from '@components/Utils/Image';
import type { ApplyListModalProps } from '@components/Modal/OfficialListApply';
import { CompactOfficialListCard } from '@components/UserLists/CompactOfficialListCard';
import { getListLink } from '@utils/list/listLink';
import icon from '@assets/logo_icon.svg';
import {
  getOfficialCategoryByTag,
  type OfficialCategoryConfig,
} from '@app/[locale]/lists/official/_categories';
import { officialNamesOf } from '@utils/list/officialTaxonomy';
import {
  buildOfficialSearchIndex,
  countCategories,
  countLabels,
  dropUselessLabel,
  EVERGREEN_GUIDES,
  EVENT_GUIDES,
  filterListsForCategory,
  filterPool,
  findMatchingGuides,
  formatHubParams,
  getDefaultSort,
  getGuideColors,
  getSecondaryActiveEvents,
  isInCategory,
  matchesLabel,
  NO_FILTER,
  parseHubParams,
  resolveFeaturedEventFromLists,
  searchOfficialLists,
  sortByListDateDesc,
  sortOfficialLists,
  type NameCount,
  type OfficialFilter,
  type OfficialHubState,
  type OfficialSortKey,
  type OfficialTab,
} from './_components/officialListsData';
import {
  OfficialListsFilterBar,
  OfficialNameOption,
  OfficialViewModeToggle,
  useOfficialNameLabel,
  type OfficialFilterSource,
  type OfficialViewMode,
} from './_components/OfficialListsFilterBar';

const ApplyListModal = dynamic<ApplyListModalProps>(
  () => import('@components/Modal/OfficialListApply'),
  { ssr: false }
);

const PAGE_SIZE = 48;
const CATEGORY_LABELS_SHOWN = 5;

function chunkLists<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

type OfficialListsPageClientProps = {
  allLists: UserList[];
  trendingListsPromise: Promise<UserList[]>;
  todayYmd: string;
  canEdit: boolean;
  initialApplyOpen?: boolean;
};

export function OfficialListsPageClient({
  allLists,
  trendingListsPromise,
  todayYmd,
  canEdit,
  initialApplyOpen,
}: OfficialListsPageClientProps) {
  const t = useTranslations();
  const formatter = useFormatter();
  const router = useRouter();
  const { authLoading } = useAuth();
  const nameLabel = useOfficialNameLabel();
  const {
    open: isApplyOpen,
    onOpen: onOpenApply,
    onClose: onCloseApply,
  } = useDisclosure({
    defaultOpen: initialApplyOpen,
  });

  // The URL holds the filter and the tab, so the back button undoes them.
  const searchParams = useSearchParams();
  const hubParams = searchParams?.toString() ?? '';
  const { filter, tab } = parseHubParams(new URLSearchParams(hubParams), allLists);

  // The search covers the tabs: it only holds for the URL where it was typed, or going back would
  // change a tab the user can't see.
  const [search, setSearch] = useState({ text: '', hubParams: '' });
  const query = search.hubParams === hubParams ? search.text : '';
  const deferredQuery = useDeferredValue(query);
  const [searchLimit, setSearchLimit] = useState(PAGE_SIZE);

  // `null` until the user picks a sort; the default depends on the filter.
  const [pickedSort, setPickedSort] = useState<OfficialSortKey | null>(null);
  const sort = pickedSort ?? getDefaultSort(filter);
  const [view, setView] = useState<OfficialViewMode>('cards');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    router.refresh();
  }, [router]);

  // Drop `?apply` once the modal is closed, so a refresh doesn't open it again.
  const handleCloseApply = () => {
    onCloseApply();
    const url = new URL(window.location.href);
    if (!url.searchParams.has('apply')) return;
    url.searchParams.delete('apply');
    window.history.replaceState(null, '', url);
  };

  // Ctrl+F / Cmd+F / F3 focuses the search bar; Escape clears & blurs (matches SearchLists.tsx).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        const isFocused = document.activeElement === searchInputRef.current;
        if (isFocused) {
          e.preventDefault();
          setSearch({ text: '', hubParams: '' });
          setSearchLimit(PAGE_SIZE);
          searchInputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Derived data (auto-memoized by React Compiler)
  const categories = countCategories(allLists);
  const searchIndex = buildOfficialSearchIndex(allLists);
  const featuredEvent = resolveFeaturedEventFromLists(allLists, todayYmd);

  const flagshipLists = featuredEvent?.lists ?? [];
  const flagshipIds = new Set(flagshipLists.map((l) => l.internal_id));
  const secondaryActiveEvents = getSecondaryActiveEvents(allLists, todayYmd, flagshipIds);
  const allCurrentActiveIds = new Set([
    ...flagshipIds,
    ...secondaryActiveEvents.map((l) => l.internal_id),
  ]);
  const currentActiveCount = allCurrentActiveIds.size;

  // Off-season fallback: 9 most recently added lists (computed synchronously from `allLists`).
  const recentlyAdded = [...allLists].sort(sortByListDateDesc).slice(0, 9);

  // Count how many lists belong to each official guide (`tags` + `lists`, matching the guide page).
  const guideListCount = (guide: OfficialCategoryConfig) =>
    filterListsForCategory(allLists, guide).length;

  // `All` tab: the category sets the pool, and the label narrows it down.
  const { category, label, onlyCurrent } = filter;
  const poolLists = filterPool(allLists, filter, allCurrentActiveIds);
  const poolLabels = countLabels(poolLists);
  const directoryLists = sortOfficialLists(
    label ? poolLists.filter((l) => matchesLabel(l, label)) : poolLists,
    sort
  );
  const visibleDirectory = directoryLists.slice(0, limit);

  // Instant deferred search across all lists
  const trimmedDeferred = deferredQuery.trim();
  const isSearching = query.trim().length > 0;
  const searchResults = trimmedDeferred ? searchOfficialLists(searchIndex, trimmedDeferred) : [];
  const visibleSearchResults = searchResults.slice(0, searchLimit);
  const matchingGuides = trimmedDeferred ? findMatchingGuides(trimmedDeferred) : [];

  // Fire search analytics once after 1.5s idle (privacy: boolean + count only, never user text).
  const searchResultCount = searchResults.length;
  useEffect(() => {
    if (!trimmedDeferred) return;
    const timer = window.setTimeout(() => {
      window.umami?.track('official-lists-search', {
        hasResults: searchResultCount > 0,
        count: searchResultCount,
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [trimmedDeferred, searchResultCount]);

  // Handlers
  const handleQueryChange = (next: string) => {
    setSearch({ text: next, hubParams });
    setSearchLimit(PAGE_SIZE);
  };

  /** Each change of filter or tab is a step of the back button. */
  const goTo = (next: OfficialHubState) => {
    const params = formatHubParams(next);
    if (params === formatHubParams({ filter, tab })) return;
    window.history.pushState(null, '', params ? `?${params}` : window.location.pathname);
  };

  const switchTab = (next: OfficialTab) => {
    handleQueryChange('');
    goTo({ filter, tab: next });
    window.umami?.track('official-lists-tab', { tab: next });
  };

  const resetAllFilters = () => {
    goTo({ filter: NO_FILTER, tab: 'all' });
    setLimit(PAGE_SIZE);
  };

  const guideOf = (name: string | null) => (name ? getOfficialCategoryByTag(name) : null);
  const contextualGuide = guideOf(label) ?? guideOf(category);

  const filterActions = {
    apply: (requested: OfficialFilter, source: OfficialFilterSource) => {
      const pool = filterPool(allLists, requested, allCurrentActiveIds);
      const next = dropUselessLabel(requested, pool);
      goTo({ filter: next, tab: 'all' });
      setLimit(PAGE_SIZE);

      // Only dropping the label is not a new choice, and a label kept from before isn't either.
      const samePool = next.category === category && next.onlyCurrent === onlyCurrent;
      const pickedLabel = !!next.label && next.label !== label;
      if (samePool && !pickedLabel) return;
      let event = pickedLabel ? 'official-lists-label' : 'official-lists-category';
      if (source === 'chip') event = 'official-lists-chip';
      window.umami?.track(event, {
        source,
        category: next.onlyCurrent ? 'happening-now' : (next.category ?? 'all'),
        ...(next.label && { label: next.label }),
      });
    },
    setSort: (nextSort: OfficialSortKey) => {
      setPickedSort(nextSort);
      window.umami?.track('official-lists-sort', { sort: nextSort });
    },
    setView: (nextView: OfficialViewMode) => {
      setView(nextView);
      window.umami?.track('official-lists-view', { view: nextView });
    },
    reset: resetAllFilters,
  };

  const hasFlagship = flagshipLists.length > 0 && !!featuredEvent;
  const hasSecondaryOnly = !hasFlagship && secondaryActiveEvents.length > 0;
  const isOffSeason = !hasFlagship && secondaryActiveEvents.length === 0;

  return (
    <>
      <ApplyListModal isOpen={isApplyOpen} onClose={handleCloseApply} />

      <Box minW={0} w="full">
        {/* Unified Top Bar: 3 tabs + Search (Ctrl+F) + Apply CTA */}
        <Flex
          p={{ base: 2, md: 2.5 }}
          mb={4}
          borderRadius="xl"
          bg="blackAlpha.400"
          borderWidth="1px"
          borderColor="whiteAlpha.200"
          gap={2.5}
          align={{ base: 'stretch', lg: 'center' }}
          justify="space-between"
          flexFlow={{ base: 'column', lg: 'row' }}
          minW={0}
        >
          <Box
            display={{ base: 'grid', sm: 'flex' }}
            gridTemplateColumns="repeat(3, minmax(0, 1fr))"
            gap={1.5}
            minW={0}
          >
            <TabPill
              active={!isSearching && tab === 'featured'}
              icon={<LuSparkles />}
              onClick={() => switchTab('featured')}
            >
              {t('Lists.officialHub-tab-featured')}
            </TabPill>
            <TabPill
              active={!isSearching && tab === 'all'}
              icon={<LuList />}
              onClick={() => switchTab('all')}
            >
              <Text as="span" display={{ base: 'inline', sm: 'none' }}>
                {t('Lists.officialHub-tab-all')}
              </Text>
              <Text as="span" display={{ base: 'none', sm: 'inline' }}>
                {t('Lists.officialHub-tab-all-count', { count: formatter.number(allLists.length) })}
              </Text>
            </TabPill>
            <TabPill
              active={!isSearching && tab === 'categories'}
              icon={<LuBookOpen />}
              onClick={() => switchTab('categories')}
            >
              <Text as="span" display={{ base: 'inline', sm: 'none' }}>
                {t('Lists.officialHub-tab-categories')}
              </Text>
              <Text as="span" display={{ base: 'none', sm: 'inline' }}>
                {t('Lists.officialHub-tab-categories-full')}
              </Text>
            </TabPill>
          </Box>

          <Flex
            gap={2}
            align="center"
            flex={{ lg: '0 1 480px' }}
            justify="flex-end"
            flexFlow={{ base: 'column', sm: 'row' }}
            minW={0}
          >
            <InputGroup
              w="full"
              flex={{ sm: '1' }}
              minW={0}
              startElement={<LuSearch />}
              endElement={
                query ? (
                  <Button
                    size="2xs"
                    variant="ghost"
                    aria-label={t('Lists.officialHub-clear')}
                    onClick={() => handleQueryChange('')}
                  >
                    <LuX />
                  </Button>
                ) : undefined
              }
            >
              <Input
                ref={searchInputRef}
                type="search"
                size="sm"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder={t('Lists.officialHub-search-placeholder', {
                  count: formatter.number(allLists.length),
                })}
                aria-label={t('Lists.officialHub-search-aria')}
                bg="whiteAlpha.100"
                borderColor="whiteAlpha.200"
              />
            </InputGroup>
            <Button
              size="sm"
              colorPalette="blue"
              loading={authLoading}
              onClick={onOpenApply}
              data-umami-event="official-apply-open"
              flexShrink={0}
              w={{ base: 'full', sm: 'auto' }}
            >
              + {t('Lists.official-apply-list')}
            </Button>
          </Flex>
        </Flex>

        {/* Global Virtualized Search Results */}
        {isSearching ? (
          <Flex
            direction="column"
            gap={3}
            bg="blackAlpha.500"
            p={{ base: 3, md: 4 }}
            borderRadius="md"
            minW={0}
            opacity={query !== deferredQuery ? 0.75 : 1}
            transition="opacity 100ms ease"
          >
            <Flex justify="space-between" align="center" gap={2} flexWrap="wrap">
              <Heading as="h2" size="md">
                {searchResults.length > 0
                  ? t('Lists.officialHub-search-results', {
                      count: formatter.number(searchResults.length),
                      query: trimmedDeferred,
                    })
                  : t('Lists.officialHub-search-empty', { query: trimmedDeferred })}
              </Heading>
              <HStack gap={2}>
                <OfficialViewModeToggle view={view} onChange={filterActions.setView} />
                <Button size="xs" variant="subtle" onClick={() => handleQueryChange('')}>
                  {t('Lists.officialHub-back')}
                </Button>
              </HStack>
            </Flex>

            {matchingGuides.length > 0 && (
              <SimpleGrid columns={{ base: 1, md: matchingGuides.length }} gap={2.5}>
                {matchingGuides.map((guide) => (
                  <GuideBanner
                    key={guide.slug}
                    guide={guide}
                    count={guideListCount(guide)}
                    source="search"
                  />
                ))}
              </SimpleGrid>
            )}

            {searchResults.length > 0 && (
              <VirtualizedOfficialGrid
                lists={visibleSearchResults}
                view={view}
                showTag
                canEdit={canEdit}
                refresh={refresh}
                trackSection="search"
              />
            )}

            {searchResults.length > searchLimit && (
              <Flex justify="center" mt={2}>
                <Button
                  size="sm"
                  variant="subtle"
                  onClick={() => setSearchLimit(searchLimit + PAGE_SIZE)}
                >
                  {t('Lists.officialHub-load-more', {
                    remaining: formatter.number(searchResults.length - searchLimit),
                  })}
                </Button>
              </Flex>
            )}
          </Flex>
        ) : tab === 'featured' ? (
          /* TAB 1: FEATURED (adapts cleanly across Event / Secondary / Off-season) */
          <Flex direction="column" gap={4} minW={0}>
            {/* 1. Flagship Event (when active within start..end+graceDays) */}
            {hasFlagship && featuredEvent && (
              <Flex
                direction="column"
                gap={4}
                bg="blackAlpha.500"
                p={{ base: 3, md: 4 }}
                borderRadius="md"
                minW={0}
              >
                <Flex
                  justify="space-between"
                  align={{ base: 'flex-start', sm: 'center' }}
                  gap={2}
                  flexWrap="wrap"
                >
                  <Heading as="h2" size="md">
                    {featuredEvent.event.title}
                  </Heading>
                  <Button asChild size="xs" variant="subtle" colorPalette="blue">
                    <MainLink
                      href={featuredEvent.event.href}
                      trackEvent="official-lists-guide"
                      trackEventLabel={featuredEvent.event.id}
                      trackEventData={{ source: 'event' }}
                    >
                      {t('Lists.officialHub-view-event')} <LuArrowRight />
                    </MainLink>
                  </Button>
                </Flex>

                <StaticCardGrid
                  lists={flagshipLists}
                  canEdit={canEdit}
                  refresh={refresh}
                  trackSection="event"
                />

                {secondaryActiveEvents.length > 0 && (
                  <Box pt={3} borderTop="1px solid" borderColor="whiteAlpha.100">
                    <Text fontSize="xs" fontWeight="bold" color="whiteAlpha.700" mb={2.5}>
                      {t('Lists.officialHub-also-happening')}
                    </Text>
                    <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap={2}>
                      {secondaryActiveEvents.map((l) => (
                        <OfficialCompactChip
                          key={l.internal_id}
                          list={l}
                          showTag
                          trackSection="happening"
                        />
                      ))}
                    </SimpleGrid>
                  </Box>
                )}
              </Flex>
            )}

            {/* 2. Trending Lists (9 cards, deduplicated against active events) */}
            <Flex
              direction="column"
              gap={3}
              bg="blackAlpha.500"
              p={{ base: 3, md: 4 }}
              borderRadius="md"
              minW={0}
            >
              <Flex
                justify="space-between"
                align={{ base: 'flex-start', sm: 'center' }}
                flexWrap="wrap"
                gap={2}
              >
                <HStack gap={2}>
                  <LuFlame color="#F6AD55" />
                  <Heading as="h2" size="md">
                    {t('Lists.trending-lists')}
                  </Heading>
                </HStack>
                <Button
                  size="xs"
                  colorPalette="blue"
                  variant="subtle"
                  onClick={() => switchTab('all')}
                >
                  {t('Lists.officialHub-view-all-lists', {
                    count: formatter.number(allLists.length),
                  })}{' '}
                  <LuArrowRight />
                </Button>
              </Flex>
              <Suspense fallback={<TrendingCardsSkeleton />}>
                <TrendingCardsStream
                  trendingListsPromise={trendingListsPromise}
                  allLists={allLists}
                  excludeIds={allCurrentActiveIds}
                  canEdit={canEdit}
                  refresh={refresh}
                />
              </Suspense>
            </Flex>

            {/* 2b. Secondary-only active events (when no flagship event is running) */}
            {hasSecondaryOnly && (
              <Flex
                direction="column"
                gap={3}
                bg="blackAlpha.500"
                p={{ base: 3, md: 4 }}
                borderRadius="md"
                minW={0}
              >
                <Heading as="h2" size="md">
                  {t('Lists.officialHub-happening-now')}
                </Heading>
                <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap={2}>
                  {secondaryActiveEvents.map((l) => (
                    <OfficialCompactChip
                      key={l.internal_id}
                      list={l}
                      showTag
                      trackSection="happening"
                    />
                  ))}
                </SimpleGrid>
              </Flex>
            )}

            {/* 3. Featured Guides (4 evergreen hubs) */}
            <Flex
              direction="column"
              gap={3}
              bg="blackAlpha.500"
              p={{ base: 3, md: 4 }}
              borderRadius="md"
              minW={0}
            >
              <Flex
                justify="space-between"
                align={{ base: 'flex-start', sm: 'baseline' }}
                flexWrap="wrap"
                gap={2}
              >
                <Heading as="h2" size="md">
                  {t('Lists.officialHub-featured-guides')}
                </Heading>
                <Button
                  size="xs"
                  variant="ghost"
                  color="blue.300"
                  onClick={() => switchTab('categories')}
                >
                  {t('Lists.officialHub-view-all-categories')} →
                </Button>
              </Flex>
              <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} gap={2.5}>
                {EVERGREEN_GUIDES.map((guide) => (
                  <GuideBanner
                    key={guide.slug}
                    guide={guide}
                    count={guideListCount(guide)}
                    source="featured"
                  />
                ))}
              </SimpleGrid>
            </Flex>

            {/* 4. Off-season fallback: Recently Added (9 cards) */}
            {isOffSeason && recentlyAdded.length > 0 && (
              <Flex
                direction="column"
                gap={3}
                bg="blackAlpha.500"
                p={{ base: 3, md: 4 }}
                borderRadius="md"
                minW={0}
              >
                <Flex
                  justify="space-between"
                  align={{ base: 'flex-start', sm: 'baseline' }}
                  flexWrap="wrap"
                  gap={2}
                >
                  <Heading as="h2" size="md">
                    {t('Lists.officialHub-recently-added')}
                  </Heading>
                  <Button
                    size="xs"
                    variant="ghost"
                    color="blue.300"
                    onClick={() => switchTab('all')}
                  >
                    {t('Lists.officialHub-view-all-lists', {
                      count: formatter.number(allLists.length),
                    })}{' '}
                    →
                  </Button>
                </Flex>
                <StaticCardGrid
                  lists={recentlyAdded}
                  canEdit={canEdit}
                  refresh={refresh}
                  trackSection="recent"
                />
              </Flex>
            )}
          </Flex>
        ) : tab === 'all' ? (
          /* TAB 2: ALL LISTS (virtualized + 48-step pagination + category and label filters) */
          <Flex
            direction="column"
            gap={3}
            bg="blackAlpha.500"
            p={{ base: 3, md: 4 }}
            borderRadius="md"
            minW={0}
          >
            <OfficialListsFilterBar
              filter={filter}
              sort={sort}
              view={view}
              actions={filterActions}
              categories={categories}
              labels={poolLabels}
              totalLists={allLists.length}
              poolCount={poolLists.length}
              currentCount={currentActiveCount}
            />

            {contextualGuide && (
              <GuideBanner
                guide={contextualGuide}
                count={guideListCount(contextualGuide)}
                source="contextual"
              />
            )}
            {category === 'Events' && !label && (
              <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} gap={2}>
                {EVENT_GUIDES.map((guide) => (
                  <GuideBanner
                    key={guide.slug}
                    guide={guide}
                    count={guideListCount(guide)}
                    source="contextual"
                  />
                ))}
              </SimpleGrid>
            )}

            <Text fontSize="xs" color="whiteAlpha.600" fontVariantNumeric="tabular-nums">
              {t('Lists.officialHub-showing', {
                shown: formatter.number(visibleDirectory.length),
                total: formatter.number(directoryLists.length),
              })}
            </Text>

            {directoryLists.length === 0 ? (
              <Box textAlign="center" py={10}>
                <Text fontWeight="bold" fontSize="sm">
                  {t('Lists.officialHub-empty-filtered')}
                </Text>
                <Button size="xs" mt={3} variant="subtle" onClick={resetAllFilters}>
                  {t('Lists.officialHub-clear-filters')}
                </Button>
              </Box>
            ) : (
              <VirtualizedOfficialGrid
                lists={visibleDirectory}
                view={view}
                showTag
                canEdit={canEdit}
                refresh={refresh}
                trackSection="all"
              />
            )}

            {directoryLists.length > limit && (
              <Flex justify="center" mt={2}>
                <Button size="sm" variant="subtle" onClick={() => setLimit(limit + PAGE_SIZE)}>
                  {t('Lists.officialHub-load-more', {
                    remaining: formatter.number(directoryLists.length - limit),
                  })}
                </Button>
              </Flex>
            )}
          </Flex>
        ) : (
          /* TAB 3: CATEGORIES & GUIDES */
          <Flex direction="column" gap={4} minW={0}>
            <Flex
              direction="column"
              gap={3}
              bg="blackAlpha.500"
              p={{ base: 3, md: 4 }}
              borderRadius="md"
              minW={0}
            >
              <Heading as="h2" size="md">
                {t('Lists.officialHub-featured-guides')}
              </Heading>
              <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} gap={2.5}>
                {EVERGREEN_GUIDES.map((guide) => (
                  <GuideBanner
                    key={guide.slug}
                    guide={guide}
                    count={guideListCount(guide)}
                    source="categories"
                  />
                ))}
              </SimpleGrid>
            </Flex>

            <Flex
              direction="column"
              gap={3}
              bg="blackAlpha.500"
              p={{ base: 3, md: 4 }}
              borderRadius="md"
              minW={0}
            >
              <Flex
                justify="space-between"
                align={{ base: 'flex-start', md: 'baseline' }}
                flexFlow={{ base: 'column', md: 'row' }}
                gap={1}
              >
                <Heading as="h2" size="md">
                  {t('Lists.officialHub-annual-event-guides')}
                </Heading>
                <Text fontSize="xs" color="whiteAlpha.600">
                  {t('Lists.officialHub-annual-event-guides-hint')}
                </Text>
              </Flex>
              <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} gap={2.5}>
                {EVENT_GUIDES.map((guide) => (
                  <GuideBanner
                    key={guide.slug}
                    guide={guide}
                    count={guideListCount(guide)}
                    source="categories"
                  />
                ))}
              </SimpleGrid>
            </Flex>

            <Flex
              direction="column"
              gap={3}
              bg="blackAlpha.500"
              p={{ base: 3, md: 4 }}
              borderRadius="md"
              minW={0}
            >
              <Heading as="h2" size="md">
                {t('Lists.officialHub-all-categories')}
              </Heading>
              <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} gap={5}>
                {categories.map(({ name, count }) => (
                  <Box key={name} minW={0}>
                    <Flex justify="space-between" align="center" mb={1}>
                      <Heading as="h3" size="xs" color="whiteAlpha.800">
                        {nameLabel(name)}
                      </Heading>
                      <Button
                        size="2xs"
                        variant="ghost"
                        color="blue.300"
                        onClick={() =>
                          filterActions.apply({ ...NO_FILTER, category: name }, 'categories-tab')
                        }
                      >
                        {t('Lists.officialHub-see-all', { count: formatter.number(count) })}
                      </Button>
                    </Flex>
                    <CategoryLabels
                      category={name}
                      labels={countLabels(allLists.filter((l) => isInCategory(l, name)))}
                      onSelect={(selected) =>
                        filterActions.apply(
                          { ...NO_FILTER, category: name, label: selected },
                          'categories-tab'
                        )
                      }
                    />
                  </Box>
                ))}
              </SimpleGrid>
            </Flex>
          </Flex>
        )}
      </Box>
    </>
  );
}

/** Labels of a category in the `Categories & Guides` tab: the most used ones, the rest on demand. */
function CategoryLabels({
  category,
  labels,
  onSelect,
}: {
  category: string;
  labels: NameCount[];
  onSelect: (label: string) => void;
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const [expanded, setExpanded] = useState(false);
  const hiddenCount = labels.length - CATEGORY_LABELS_SHOWN;
  const shown = expanded ? labels : labels.slice(0, CATEGORY_LABELS_SHOWN);

  const toggle = () => {
    if (!expanded) window.umami?.track('official-lists-more-labels', { category });
    setExpanded(!expanded);
  };

  return (
    <Flex direction="column" gap={1}>
      {shown.map((entry) => (
        <OfficialNameOption
          key={entry.name}
          name={entry.name}
          count={entry.count}
          onClick={() => onSelect(entry.name)}
        />
      ))}
      {hiddenCount > 0 && (
        <Button
          size="2xs"
          variant="ghost"
          color="blue.300"
          alignSelf="flex-start"
          aria-expanded={expanded}
          onClick={toggle}
        >
          {expanded
            ? t('Lists.officialHub-see-less')
            : t('Lists.officialHub-see-more', { count: formatter.number(hiddenCount) })}
        </Button>
      )}
    </Flex>
  );
}

function TrendingCardsSkeleton() {
  return (
    <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap={3}>
      {Array.from({ length: 9 }).map((_, index) => (
        <Skeleton key={index} h="112px" borderRadius="md" />
      ))}
    </SimpleGrid>
  );
}

function TrendingCardsStream({
  trendingListsPromise,
  allLists,
  excludeIds,
  canEdit,
  refresh,
}: {
  trendingListsPromise: Promise<UserList[]>;
  allLists: UserList[];
  excludeIds: ReadonlySet<number>;
  canEdit: boolean;
  refresh: () => void;
}) {
  const trendingLists = use(trendingListsPromise);

  // Deduplicate Trending Lists against currently featured event lists (9 cards).
  const filtered = trendingLists.filter((l) => !excludeIds.has(l.internal_id));
  let displayTrending: UserList[];
  if (filtered.length >= 9) {
    displayTrending = filtered.slice(0, 9);
  } else {
    // Fallback if Umami returned fewer than 9 non-event lists: top up with newest non-event lists.
    const seen = new Set(filtered.map((l) => l.internal_id));
    const extras = [...allLists]
      .sort(sortByListDateDesc)
      .filter((l) => !excludeIds.has(l.internal_id) && !seen.has(l.internal_id));
    displayTrending = [...filtered, ...extras].slice(0, 9);
  }

  return (
    <StaticCardGrid
      lists={displayTrending}
      canEdit={canEdit}
      refresh={refresh}
      trackEvent="official-trending"
      trackSection="trending"
    />
  );
}

function StaticCardGrid({
  lists,
  canEdit,
  refresh,
  trackEvent,
  trackSection,
}: {
  lists: UserList[];
  canEdit: boolean;
  refresh: () => void;
  trackEvent?: string;
  trackSection: string;
}) {
  return (
    <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap={3}>
      {lists.map((l) => (
        <CompactOfficialListCard
          key={l.internal_id}
          list={l}
          canEdit={canEdit}
          refresh={refresh}
          trackEvent={trackEvent}
          trackSection={trackSection}
        />
      ))}
    </SimpleGrid>
  );
}

function VirtualizedOfficialGrid({
  lists,
  view,
  showTag,
  canEdit,
  refresh,
  trackSection,
}: {
  lists: UserList[];
  view: OfficialViewMode;
  showTag: boolean;
  canEdit: boolean;
  refresh: () => void;
  trackSection: string;
}) {
  const cols = useBreakpointValue({ base: 1, md: 2, xl: 3 }, { fallback: 'xl' }) ?? 3;
  const rows = chunkLists(lists, cols);

  return (
    <Flex direction="column" gap={view === 'cards' ? 3 : 2}>
      <ViewportList items={rows} viewportRef={null} initialPrerender={4} overscan={3}>
        {(row) => (
          <SimpleGrid
            key={row.map((l) => l.internal_id).join('-')}
            columns={{ base: 1, md: 2, xl: 3 }}
            gap={view === 'cards' ? 3 : 2}
          >
            {row.map((l) =>
              view === 'cards' ? (
                <CompactOfficialListCard
                  key={l.internal_id}
                  list={l}
                  canEdit={canEdit}
                  refresh={refresh}
                  trackSection={trackSection}
                />
              ) : (
                <OfficialCompactChip
                  key={l.internal_id}
                  list={l}
                  showTag={showTag}
                  trackSection={trackSection}
                />
              )
            )}
          </SimpleGrid>
        )}
      </ViewportList>
    </Flex>
  );
}

function TabPill({
  active,
  icon: tabIcon,
  onClick,
  children,
}: {
  active: boolean;
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      size={{ base: 'xs', sm: 'sm' }}
      px={{ base: 2, sm: 3 }}
      minW={0}
      flexShrink={0}
      variant={active ? 'solid' : 'ghost'}
      colorPalette={active ? 'blue' : 'gray'}
      onClick={onClick}
    >
      <Box display={{ base: 'none', sm: 'inline-flex' }}>{tabIcon}</Box>
      {children}
    </Button>
  );
}

function OfficialCompactChip({
  list,
  showTag = false,
  trackSection,
}: {
  list: UserList;
  showTag?: boolean;
  trackSection: string;
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const colors = getGuideColors(list.colorHex || '#4A5568');
  const names = showTag ? officialNamesOf(list) : [];
  const details = [`${formatter.number(list.itemCount ?? 0)} ${t('General.items')}`, ...names];

  return (
    <Link asChild display="block" h="100%" minW={0} _hover={{ textDecoration: 'none' }}>
      <MainLink
        href={getListLink(list)}
        prefetch={false}
        trackEvent="official-lists-card"
        trackEventLabel={list.slug ?? String(list.internal_id)}
        trackEventData={{ section: trackSection }}
      >
        <Flex
          gap={3}
          p={2}
          pr={3}
          h="100%"
          align="center"
          borderRadius="lg"
          bg="whiteAlpha.50"
          transition="background 150ms ease"
          _hover={{ bg: 'whiteAlpha.150' }}
          minW={0}
        >
          <Flex
            w="40px"
            h="40px"
            flex="0 0 auto"
            borderRadius="md"
            overflow="hidden"
            bg={`rgba(${colors.rgb}, 0.35)`}
            boxShadow={`0 0 0 2px ${colors.ring}`}
            align="center"
            justify="center"
          >
            {list.coverURL ? (
              <ChakraImg
                src={list.coverURL}
                alt=""
                loading="lazy"
                w="100%"
                h="100%"
                objectFit="cover"
              />
            ) : (
              <Image src={icon} width={22} style={{ opacity: 0.85 }} alt="" />
            )}
          </Flex>
          <Box minW={0} flex="1">
            <Text fontWeight="semibold" fontSize="sm" lineClamp={1}>
              {list.name.trim()}
            </Text>
            <Text
              fontSize="xs"
              color="whiteAlpha.600"
              lineClamp={1}
              fontVariantNumeric="tabular-nums"
            >
              {details.join(' · ')}
            </Text>
          </Box>
        </Flex>
      </MainLink>
    </Link>
  );
}

function GuideBanner({
  guide,
  count,
  source,
}: {
  guide: OfficialCategoryConfig;
  count: number;
  source: 'featured' | 'contextual' | 'categories' | 'search';
}) {
  const t = useTranslations();
  const formatter = useFormatter();
  const colors = getGuideColors(guide.color);

  return (
    <Link asChild display="flex" h="100%" minW={0} _hover={{ textDecoration: 'none' }}>
      <MainLink
        href={`/lists/official/${guide.slug}`}
        prefetch={false}
        style={{ width: '100%' }}
        trackEvent="official-lists-guide"
        trackEventLabel={guide.slug}
        trackEventData={{ source }}
      >
        <Flex
          w="full"
          align="center"
          gap={3}
          p={2.5}
          borderWidth="1px"
          borderColor={`rgba(${colors.rgb}, 0.3)`}
          borderRadius="lg"
          bg={`rgba(${colors.rgb}, 0.06)`}
          transition="border-color 150ms ease, background 150ms ease"
          _hover={{
            borderColor: `rgba(${colors.rgb}, 0.7)`,
            bg: `rgba(${colors.rgb}, 0.14)`,
          }}
          minW={0}
        >
          <ChakraImg
            src={guide.image}
            alt={guide.name}
            boxSize="44px"
            borderRadius="md"
            objectFit="cover"
            flexShrink={0}
            loading="lazy"
          />
          <Box minW={0} flex="1">
            <Text fontWeight="bold" fontSize="sm" lineClamp={1}>
              {guide.name}
            </Text>
            <Text fontSize="xs" color="gray.400" lineClamp={1}>
              {formatter.number(count)} {t('General.lists')} ·{' '}
              <Text as="span" color={colors.readable} fontWeight="semibold">
                {t('Lists.officialHub-open-guide')}
              </Text>
            </Text>
          </Box>
        </Flex>
      </MainLink>
    </Link>
  );
}
