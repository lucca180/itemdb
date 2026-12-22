'use client';

import {
  Button,
  Input,
  InputGroup,
  CloseButton,
  Text,
  Flex,
  Kbd,
  Icon,
  Box,
  useMediaQuery,
} from '@chakra-ui/react';
import { FastModal } from '@components/ui/fast-modal';
import axios from 'axios';
import dynamic from 'next/dynamic';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { IoClose, IoSearchOutline } from 'react-icons/io5';
import { MdArrowDownward, MdArrowUpward, MdOutlineKeyboardReturn } from 'react-icons/md';
import queryString from 'query-string';
import { getFiltersDiff, parseFilters } from '@utils/parseFilters';
import { trackWhenIdle, type OmniPreview } from '@utils/umami';
import { useSearchListScope } from '@components/Search/searchListScope';
import { useTranslations } from 'next-intl';
import type { ItemData, UserList, ShopInfo } from '@types';
import type { SearchCard } from '@components/Search/SearchModalContent';

const SearchModalContent = dynamic(() => import('@components/Search/SearchModalContent'), {
  loading: () => <SearchModalBodySkeleton />,
  ssr: false,
});

type SearchResult = {
  items: ItemData[];
  officialLists: UserList[];
  userLists: UserList[];
  restockShop: ShopInfo[];
};

type SearchModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
};

// Previews start at 3 characters, except numbers ("13", "#1", "+1"): short words match too much.
const canPreview = (value: string) => {
  const query = value.trim();
  return query.length >= 3 || /^[#+]?\d+$/.test(query);
};

const SearchModalBodySkeleton = () => (
  <Flex as="section" flexFlow="column" gap={2} py={2}>
    <Box w="70px" h="14px" bg="whiteAlpha.200" borderRadius="sm" />
    <Flex flexFlow="column" gap={2}>
      {Array.from({ length: 5 }).map((_, index) => (
        <Box key={index} h="40px" borderRadius="sm" bg="whiteAlpha.200" />
      ))}
    </Flex>
  </Flex>
);

const SearchModal = (props: SearchModalProps) => {
  const t = useTranslations();
  const { isOpen, onClose, initialQuery = '' } = props;
  const [search, setSearch] = useState<string>('');
  const [searchCards, setSearchCards] = useState<SearchCard[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusedIndexRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const preSearchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [isMobile, isFullscreen] = useMediaQuery(['(hover: none)', '(max-width: 61.99em)'], {
    fallback: [false, false],
  });
  // Defer heavy results UI only on the first open (INP); keep mounted afterward.
  const [showContent, setShowContent] = useState(false);
  const [excludeListScope, setExcludeListScope] = useState(false);
  const listScope = useSearchListScope();
  // The query waiting for a preview and the one the preview on screen answers. A prefilled query
  // that nobody touched asks for no preview.
  const [requestedQuery, setRequestedQuery] = useState('');
  const [previewedQuery, setPreviewedQuery] = useState('');

  // Reset modal state from the header query when it opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setSearch(initialQuery);
      setExcludeListScope(false);
      setSearchCards([]);
      setLoading(false);
      setRequestedQuery('');
      setPreviewedQuery('');
    }
  }

  let preview: OmniPreview = 'none';
  if (requestedQuery) {
    if (previewedQuery !== requestedQuery) preview = 'loading';
    else preview = searchCards.length > 0 ? 'shown' : 'empty';
  }

  // Closing without choosing anything: Esc, the X or a click outside.
  const handleDismiss = () => {
    trackWhenIdle('omni-dismiss', { preview });
    onClose();
  };

  // The focused row resets on close: the content highlights it in a layout effect on the next
  // open, before any effect of this component could reset it.
  useEffect(() => {
    if (isOpen) return;
    abortControllerRef.current?.abort();
    focusedIndexRef.current = 0;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || showContent) return;
    const raf = requestAnimationFrame(() => setShowContent(true));
    return () => cancelAnimationFrame(raf);
  }, [isOpen, showContent]);

  // Filters and sort of the current search carry over to a new query; the page never does.
  const getUrlFilters = useCallback(() => {
    const urlSearch = typeof window !== 'undefined' ? window.location.search : '';
    const queryStrings = queryString.parse(urlSearch, { arrayFormat: 'bracket' });

    const urlFilters = getFiltersDiff(queryStrings);
    delete urlFilters.page;
    return urlFilters;
  }, []);

  const buildSearchUrl = useCallback(
    (searchQuery: string) => {
      const queryFilters = { ...getUrlFilters() };
      if (excludeListScope) delete queryFilters.list_id;

      if (!searchQuery.trim()) {
        const paramsString = queryString.stringify(queryFilters, {
          arrayFormat: 'bracket',
        });
        return paramsString ? `/search?${paramsString}` : '/search';
      }

      const [filters, query] = parseFilters(searchQuery);
      const params = getFiltersDiff(filters);

      let paramsString = queryString.stringify(
        { ...queryFilters, ...params },
        {
          arrayFormat: 'bracket',
        }
      );

      paramsString = paramsString ? '&' + paramsString : '';

      return `/search?s=${encodeURIComponent(query)}${paramsString}`;
    },
    [getUrlFilters, excludeListScope]
  );

  // Read when the modal opens: the URL can change between openings without a re-render here.
  const rawUrlFilters = useMemo(() => (isOpen ? getUrlFilters() : {}), [isOpen, getUrlFilters]);
  const urlFilters = useMemo(() => {
    if (!excludeListScope) return rawUrlFilters;
    const next = { ...rawUrlFilters };
    delete next.list_id;
    return next;
  }, [rawUrlFilters, excludeListScope]);
  const listName =
    !excludeListScope && listScope && Number(rawUrlFilters.list_id) === listScope.id
      ? listScope.name
      : undefined;

  const deferredSearch = useDeferredValue(search);
  const liveSearchUrl = useMemo(
    () => buildSearchUrl(deferredSearch),
    [buildSearchUrl, deferredSearch]
  );

  const preSearch = async (newSearch: string) => {
    if (!canPreview(newSearch)) {
      setSearchCards([]);
      focusedIndexRef.current = 0;
      return;
    }
    setLoading(true);

    try {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const searchRes = await axios.get('/api/v1/search/omni', {
        signal: controller.signal,
        params: {
          s: newSearch.trim(),
          limit: 5,
        },
      });

      const result = searchRes.data as SearchResult;

      let i = 1;

      const cards: SearchCard[] = [
        ...result.items.map((item) => ({ index: i++, type: 'item', data: item }) as const),
        ...result.officialLists.map((list) => ({ index: i++, type: 'list', data: list }) as const),
        ...result.restockShop.map((shop) => ({ index: i++, type: 'shop', data: shop }) as const),
        ...result.userLists.map((list) => ({ index: i++, type: 'my-lists', data: list }) as const),
      ];

      focusedIndexRef.current = 0;
      setSearchCards(cards);
      setPreviewedQuery(newSearch.trim());
    } catch (e) {
      if (!axios.isCancel(e)) console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    return () => clearTimeout(preSearchTimerRef.current);
  }, []);

  const clearSearch = () => {
    setSearch('');
    focusedIndexRef.current = 0;
    setSearchCards([]);
    setLoading(false);
    setRequestedQuery('');
    clearTimeout(preSearchTimerRef.current);
    inputRef.current?.focus();
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setSearch(newValue);
    focusedIndexRef.current = 0;

    clearTimeout(preSearchTimerRef.current);
    setRequestedQuery(canPreview(newValue) ? newValue.trim() : '');
    setPreviewedQuery('');

    if (!canPreview(newValue)) {
      setSearchCards([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    preSearchTimerRef.current = setTimeout(() => void preSearch(newValue), 300);
  };

  return (
    <FastModal
      open={isOpen}
      onClose={handleDismiss}
      initialFocusRef={inputRef}
      compensateScrollbar={!isFullscreen}
      aria-labelledby="omni-search-label"
    >
      <InputGroup
        outline="none"
        border="none !important"
        startElement={<Icon as={IoSearchOutline} color="gray.500" boxSize="24px" aria-hidden />}
        startElementProps={{ pointerEvents: 'none', h: '100%' }}
        endElement={
          <>
            <Button size="xs" variant="ghost" onClick={clearSearch}>
              {t('General.clear')}
            </Button>
            <CloseButton onClick={handleDismiss} />
          </>
        }
        endElementProps={{ h: '100%', w: 'auto' }}
      >
        <Input
          ref={inputRef}
          autoComplete="off"
          // mobile keyboards: "Search" return key, and no autocorrect mangling item names
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          id="omni-search"
          variant="subtle"
          placeholder={
            listName
              ? t('Search.omni-placeholder-in-list', { name: listName })
              : t('Search.omni-placeholder')
          }
          size="lg"
          bg="blackAlpha.600"
          borderBottomRadius="none"
          pl="40px"
          onChange={handleSearchChange}
          value={search}
          fontSize={{ base: 'sm', lg: 'md' }}
          border="none !important"
          _hover={{ bg: 'blackAlpha.600' }}
          _focus={{
            bg: 'blackAlpha.600',
            outline: 'none',
            border: 'none',
          }}
        />
      </InputGroup>
      {listName && (
        <Flex
          px={4}
          py={1.5}
          bg="blackAlpha.400"
          borderBottom="1px solid"
          borderColor="whiteAlpha.100"
          alignItems="center"
          justifyContent="space-between"
          gap={2}
        >
          <Text fontSize="xs" color="whiteAlpha.800" truncate>
            {t('Search.searching-in-list', { name: listName })}
          </Text>
          <Button
            size="2xs"
            variant="ghost"
            color="whiteAlpha.700"
            _hover={{ color: 'white', bg: 'whiteAlpha.200' }}
            flexShrink={0}
            onClick={() => {
              setExcludeListScope(true);
              inputRef.current?.focus();
            }}
          >
            {t('Search.remove-list-scope')}
            <IoClose />
          </Button>
        </Flex>
      )}
      <label
        htmlFor="omni-search"
        id="omni-search-label"
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          borderWidth: 0,
        }}
      >
        {t('Search.search')}
      </label>
      <FastModal.Body>
        {showContent ? (
          <SearchModalContent
            isOpen={isOpen}
            search={search}
            searchCards={searchCards}
            loading={loading}
            preview={preview}
            liveSearchUrl={liveSearchUrl}
            buildSearchUrl={buildSearchUrl}
            inheritedFilters={urlFilters}
            listName={listName}
            canClearQuery={initialQuery.trim().length > 0}
            onClose={onClose}
            inputRef={inputRef}
            focusedIndexRef={focusedIndexRef}
            isMobile={isMobile}
          />
        ) : (
          isOpen && <SearchModalBodySkeleton />
        )}
      </FastModal.Body>
      <FastModal.Footer>
        <Flex gap={4} color="whiteAlpha.700">
          <Flex alignItems="center" gap={1}>
            <Kbd>
              <MdArrowUpward />
            </Kbd>
            <Kbd>
              <MdArrowDownward />
            </Kbd>
            <Text fontSize="xs">{t('Search.navigate')}</Text>
          </Flex>
          <Flex alignItems="center" gap={1}>
            <Kbd>
              <MdOutlineKeyboardReturn />
            </Kbd>
            <Text fontSize="xs">{t('Search.select')}</Text>
          </Flex>
          <Flex alignItems="center" gap={1}>
            <Kbd>esc</Kbd>
            <Text fontSize="xs">{t('General.close')}</Text>
          </Flex>
        </Flex>
      </FastModal.Footer>
    </FastModal>
  );
};

export default SearchModal;
