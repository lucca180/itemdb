'use client';

import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Badge, Box, Flex, Image, Input, Spinner, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { BsPlusLg, BsSearch } from 'react-icons/bs';
import { useAuth } from '@utils/auth';
import type { ItemData } from '@types';

type NCItemSearchProps = {
  placeholder: string;
  onSelect: (item: ItemData | string) => void;
  size?: 'sm' | 'md';
};

export function NCItemSearch({ placeholder, onSelect, size = 'sm' }: NCItemSearchProps) {
  const t = useTranslations();
  const { waitForApiSession } = useAuth();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ItemData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        await waitForApiSession();
        if (cancelled) return;
        const res = await axios.get('/api/v1/search/omni', {
          signal: controller.signal,
          params: {
            only: ['items'],
            type: ['nc'],
            limit: 15,
            s: trimmed,
          },
        });
        if (cancelled) return;
        setItems((res.data?.items ?? []) as ItemData[]);
        setHighlightIndex(0);
      } catch {
        if (!cancelled) {
          setItems([]);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, waitForApiSession]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const commitSelection = (payload: ItemData | string) => {
    onSelect(payload);
    setQuery('');
    setItems([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const trimmedQuery = query.trim();
  const hasExactMatch = items.some((opt) => opt.name.toLowerCase() === trimmedQuery.toLowerCase());
  const showCreatable = trimmedQuery.length >= 2 && !hasExactMatch;
  const totalSelectable = items.length + (showCreatable ? 1 : 0);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && trimmedQuery && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
    }
    if (e.key === 'Escape') {
      setIsOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalSelectable > 0) {
        setHighlightIndex((idx) => (idx + 1) % totalSelectable);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalSelectable > 0) {
        setHighlightIndex((idx) => (idx - 1 + totalSelectable) % totalSelectable);
      }
      return;
    }
    if (e.key === 'Enter' && trimmedQuery) {
      e.preventDefault();
      if (highlightIndex < items.length) {
        commitSelection(items[highlightIndex]);
      } else if (showCreatable) {
        commitSelection(trimmedQuery);
      }
    }
  };

  return (
    <Box ref={containerRef} position="relative" w="100%">
      <Flex
        align="center"
        bg="blackAlpha.400"
        borderWidth="1px"
        borderColor={isOpen ? 'yellow.400' : 'whiteAlpha.200'}
        borderRadius="lg"
        px={3}
        gap={2}
        transition="border-color 0.15s ease"
        _hover={{ borderColor: isOpen ? 'yellow.400' : 'whiteAlpha.300' }}
      >
        <Box color="whiteAlpha.500" flexShrink={0} aria-hidden="true">
          <BsSearch size={size === 'sm' ? 13 : 15} />
        </Box>
        <Input
          ref={inputRef}
          size={size}
          variant="flushed"
          border="none"
          outline="none"
          _focusVisible={{ outline: 'none', boxShadow: 'none' }}
          placeholder={placeholder}
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            const nextVal = e.target.value;
            setQuery(nextVal);
            if (nextVal.trim().length < 2) {
              setItems([]);
              setIsLoading(false);
            }
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {isLoading && <Spinner size="xs" color="yellow.300" flexShrink={0} />}
      </Flex>

      {isOpen && trimmedQuery.length > 0 && (
        <Box
          position="absolute"
          top="calc(100% + 6px)"
          left={0}
          right={0}
          zIndex={40}
          bg="gray.800"
          borderWidth="1px"
          borderColor="whiteAlpha.200"
          borderRadius="lg"
          boxShadow="2xl"
          overflow="hidden"
          maxH="310px"
          overflowY="auto"
        >
          {items.map((opt, idx) => {
            const isActive = idx === highlightIndex;
            return (
              <Flex
                key={opt.internal_id}
                align="center"
                gap={2.5}
                px={3}
                py={2}
                cursor="pointer"
                bg={isActive ? 'whiteAlpha.150' : 'transparent'}
                borderBottomWidth="1px"
                borderColor="whiteAlpha.100"
                _hover={{ bg: 'whiteAlpha.150' }}
                onMouseEnter={() => setHighlightIndex(idx)}
                onClick={() => commitSelection(opt)}
              >
                <Image
                  src={opt.image}
                  alt={opt.name}
                  boxSize="34px"
                  borderRadius="md"
                  bg="blackAlpha.400"
                  objectFit="contain"
                  flexShrink={0}
                />
                <Flex direction="column" flex={1} minW={0}>
                  <Text fontSize="sm" fontWeight="medium" lineClamp={1}>
                    {opt.name}
                  </Text>
                  <Flex align="center" gap={1.5} mt={0.5}>
                    {opt.ncValue?.range ? (
                      <Badge size="xs" colorPalette="yellow" variant="subtle">
                        {t('Owls.lebron-caps-chip', { range: opt.ncValue.range })} caps
                      </Badge>
                    ) : (
                      <Text fontSize="2xs" color="whiteAlpha.500">
                        {t('Owls.no-lebron-value')}
                      </Text>
                    )}
                    {opt.ncValue?.isVolatile && (
                      <Badge size="xs" colorPalette="orange" variant="subtle">
                        {t('ItemPage.lebron-volatile')}
                      </Badge>
                    )}
                  </Flex>
                </Flex>
                <Box color="yellow.300" flexShrink={0} aria-hidden="true">
                  <BsPlusLg size={12} />
                </Box>
              </Flex>
            );
          })}

          {showCreatable && (
            <Flex
              align="center"
              justify="space-between"
              gap={2}
              px={3}
              py={2.5}
              cursor="pointer"
              bg={highlightIndex === items.length ? 'whiteAlpha.150' : 'blackAlpha.300'}
              _hover={{ bg: 'whiteAlpha.150' }}
              onMouseEnter={() => setHighlightIndex(items.length)}
              onClick={() => commitSelection(trimmedQuery)}
            >
              <Text fontSize="xs" color="yellow.200">
                {t('ItemPage.add-x', { x: trimmedQuery })}
              </Text>
            </Flex>
          )}

          {!isLoading && items.length === 0 && !showCreatable && (
            <Box px={3} py={3}>
              <Text fontSize="xs" color="whiteAlpha.600">
                {t('Owls.search-min-chars')}
              </Text>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
