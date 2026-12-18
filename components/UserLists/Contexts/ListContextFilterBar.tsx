'use client';

import { useMemo } from 'react';
import { Box, Button, Flex, Text } from '@chakra-ui/react';
import { LuInfo } from 'react-icons/lu';
import { useTranslations } from 'next-intl';
import type { ListContext } from '@types';
import {
  ListContextPopover,
  contextTextColor,
} from '@components/UserLists/Contexts/ListContextPopover';

/** Show at most this many context chips inline; the rest open the contexts modal. */
const MAX_INLINE_CHIPS = 2;

type ListContextFilterChipProps = {
  context: ListContext;
  count: number;
  isActive: boolean;
  onSelect?: () => void;
  onSeeAll?: (contextId: number) => void;
  /** Disable interactive filtering/popover (e.g. inside the editor preview) */
  interactive?: boolean;
};

/** Single split pill: clicking the label filters by context; the ⓘ button opens its details. */
export function ListContextFilterChip({
  context,
  count,
  isActive,
  onSelect,
  onSeeAll,
  interactive = true,
}: ListContextFilterChipProps) {
  const t = useTranslations();
  const textColor = isActive ? contextTextColor(context.color) : 'whiteAlpha.900';

  const infoButton = (
    <Flex
      as="button"
      aria-label={t('Lists.contexts-info-aria', { badge: context.badgeText })}
      px={2}
      py="5px"
      alignItems="center"
      justifyContent="center"
      alignSelf="stretch"
      cursor={interactive ? 'help' : 'default'}
      borderLeft="1px solid"
      borderColor={isActive ? 'blackAlpha.200' : 'whiteAlpha.200'}
      _hover={interactive ? { bg: isActive ? 'blackAlpha.200' : 'whiteAlpha.200' } : undefined}
    >
      <LuInfo size={12} strokeWidth={2.5} />
    </Flex>
  );

  return (
    <Flex
      alignItems="center"
      flexShrink={0}
      borderRadius="full"
      overflow="hidden"
      fontSize="xs"
      fontWeight="semibold"
      opacity={!isActive && count === 0 ? 0.55 : 1}
      transition="background 0.12s ease, opacity 0.12s ease"
      style={
        isActive
          ? {
              background: context.color,
              color: textColor,
              border: `1px solid ${context.color}`,
            }
          : {
              background: 'rgba(255, 255, 255, 0.08)',
              color: textColor,
              border: `1px solid color-mix(in srgb, ${context.color} 55%, transparent)`,
            }
      }
    >
      <Flex
        as="button"
        aria-pressed={interactive ? isActive : undefined}
        px={2.5}
        py="5px"
        gap={1.5}
        alignItems="center"
        cursor={interactive ? 'pointer' : 'default'}
        _hover={interactive ? { bg: isActive ? 'blackAlpha.100' : 'whiteAlpha.100' } : undefined}
        onClick={interactive ? onSelect : undefined}
      >
        {!isActive && (
          <Box
            w="8px"
            h="8px"
            borderRadius="full"
            flex="0 0 auto"
            style={{ background: context.color }}
          />
        )}
        <Text as="span">{context.badgeText}</Text>
        <Text as="span" opacity={0.75}>
          ({count})
        </Text>
      </Flex>
      {interactive ? (
        <ListContextPopover contexts={[context]} onSeeAll={onSeeAll} trackAs="list-chip">
          {infoButton}
        </ListContextPopover>
      ) : (
        infoButton
      )}
    </Flex>
  );
}

type ListContextFilterBarProps = {
  contexts: ListContext[];
  /** Item count per context id (falls back to `context.itemIids.length`). */
  countsById: Map<number, number>;
  totalCount: number;
  selectedContextId: number | null;
  onSelect: (contextId: number | null) => void;
  onSeeAll?: (contextId: number) => void;
  /** Opens the full contexts modal from the overflow "+N more" chip. */
  onOpenModal?: () => void;
  /** Keep chips on a single non-wrapping line (for horizontal-scroll toolbar rails). */
  nowrap?: boolean;
  /** Optional custom active styling for the "All" chip (e.g. normalized list theme color). */
  allActiveStyle?: {
    bg: string;
    hoverBg: string;
    color: string;
    borderColor: string;
  };
};

/**
 * Filter chips shown above the ungrouped item grid, sorted by item count (largest first).
 * Shows the first 2 contexts inline; additional contexts collapse into a 3rd chip that opens
 * the full contexts modal.
 */
export function ListContextFilterBar({
  contexts,
  countsById,
  totalCount,
  selectedContextId,
  onSelect,
  onSeeAll,
  onOpenModal,
  nowrap = false,
  allActiveStyle,
}: ListContextFilterBarProps) {
  const t = useTranslations();

  const sortedContexts = useMemo(
    () =>
      [...contexts].sort((a, b) => {
        const countA = countsById.get(a.internal_id) ?? a.itemIids.length;
        const countB = countsById.get(b.internal_id) ?? b.itemIids.length;
        return countB - countA;
      }),
    [contexts, countsById]
  );

  if (!sortedContexts.length) return null;

  const hasOverflow = sortedContexts.length > MAX_INLINE_CHIPS;
  const visibleContexts = (() => {
    if (!hasOverflow) return sortedContexts;
    const slice = sortedContexts.slice(0, MAX_INLINE_CHIPS);
    if (selectedContextId !== null && !slice.some((ctx) => ctx.internal_id === selectedContextId)) {
      const active = sortedContexts.find((ctx) => ctx.internal_id === selectedContextId);
      if (active) return [...slice.slice(0, MAX_INLINE_CHIPS - 1), active];
    }
    return slice;
  })();

  const hiddenCount = sortedContexts.length - visibleContexts.length;

  return (
    <Flex
      gap={2}
      flexWrap={nowrap ? 'nowrap' : 'wrap'}
      justifyContent={nowrap ? 'flex-start' : { base: 'center', md: 'flex-start' }}
      alignItems="center"
    >
      <Button
        size="xs"
        h={nowrap ? '28px' : undefined}
        flexShrink={0}
        borderRadius="full"
        variant={selectedContextId === null ? 'solid' : 'subtle'}
        aria-pressed={selectedContextId === null}
        bg={selectedContextId === null && allActiveStyle ? allActiveStyle.bg : undefined}
        color={selectedContextId === null && allActiveStyle ? allActiveStyle.color : undefined}
        borderWidth={selectedContextId === null && allActiveStyle ? '1px' : undefined}
        borderColor={
          selectedContextId === null && allActiveStyle ? allActiveStyle.borderColor : undefined
        }
        _hover={
          selectedContextId === null && allActiveStyle ? { bg: allActiveStyle.hoverBg } : undefined
        }
        onClick={() => onSelect(null)}
      >
        {t('Lists.contexts-filter-all')}
        <Text as="span" opacity={0.75} fontSize="xs">
          ({totalCount})
        </Text>
      </Button>

      {visibleContexts.map((context) => {
        const isActive = selectedContextId === context.internal_id;
        const count = countsById.get(context.internal_id) ?? context.itemIids.length;

        return (
          <ListContextFilterChip
            key={context.internal_id}
            context={context}
            count={count}
            isActive={isActive}
            onSelect={() => onSelect(isActive ? null : context.internal_id)}
            onSeeAll={onSeeAll}
          />
        );
      })}

      {hasOverflow && onOpenModal && (
        <Button size="xs" flexShrink={0} borderRadius="full" variant="subtle" onClick={onOpenModal}>
          {t('Lists.contexts-filter-more', { count: hiddenCount })}
        </Button>
      )}
    </Flex>
  );
}
