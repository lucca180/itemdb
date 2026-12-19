'use client';

import { useState } from 'react';
import {
  Button,
  Flex,
  HStack,
  Icon,
  Popover,
  Portal,
  Separator,
  Text,
  VStack,
} from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { BsFilter } from 'react-icons/bs';
import { LuChevronDown, LuX } from 'react-icons/lu';
import type { ListViewFilters } from '@app/[locale]/lists/[username]/[list_id]/useListViewFilters';
import { LIST_QUICK_FILTER_META, type ListQuickFilterPreset } from '@utils/list/listQuickFilters';
import { LIST_QUICK_FILTER_ICONS } from '@components/UserLists/listQuickFilterIcons';
import type { ListToolbarAccent } from './toolbarAccent';
import { ToolbarCountBadge, ToolbarMenuButton } from './ToolbarMenuButton';

type QuickFilters = ListViewFilters['quickFilters'];

type ToolbarFiltersProps = {
  quickFilters: QuickFilters;
  serverFilterCount: number;
  isServerFiltered: boolean;
  isLoading: boolean;
  accent: ListToolbarAccent;
  onOpenModal: () => void;
};

const trackQuickFilter = (preset: ListQuickFilterPreset, action: 'apply' | 'clear') =>
  window.umami?.track('list-quick-filter', { preset, action, source: 'toolbar' });

/** Quick filters in a popover, or straight to the modal when the list has none. */
export function ToolbarFilters({
  quickFilters,
  serverFilterCount,
  isServerFiltered,
  isLoading,
  accent,
  onOpenModal,
}: ToolbarFiltersProps) {
  const t = useTranslations();
  const [isOpen, setIsOpen] = useState(false);
  const { presets, counts, active: activePreset, select: selectPreset } = quickFilters;

  const buttonProps = {
    accent,
    icon: <BsFilter />,
    label: t('Lists.toolbar-filters'),
    labelFrom: 'lg' as const,
    isActive: isServerFiltered || activePreset !== null,
    activeCount: serverFilterCount + (activePreset ? 1 : 0),
    loading: isLoading,
    title: t('Search.search-filters'),
    'aria-label': t('Search.search-filters'),
  };

  if (!presets.length) return <ToolbarMenuButton {...buttonProps} onClick={onOpenModal} />;

  return (
    <Popover.Root
      open={isOpen}
      onOpenChange={({ open }) => {
        if (open) window.umami?.track('list-filters-menu-open');
        setIsOpen(open);
      }}
      positioning={{ placement: 'bottom-end' }}
    >
      <Popover.Trigger asChild>
        <ToolbarMenuButton {...buttonProps}>
          <Icon as={LuChevronDown} boxSize={3} />
        </ToolbarMenuButton>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content bg="gray.800" borderColor="whiteAlpha.200" w="285px">
            <Popover.Body p={3}>
              <VStack align="stretch" gap={2.5}>
                <HStack justify="space-between">
                  <Text fontSize="2xs" fontWeight="bold" textTransform="uppercase" color="gray.400">
                    {t('Lists.quick-filters')}
                  </Text>
                  {activePreset && (
                    <Button
                      size="2xs"
                      variant="ghost"
                      onClick={() => {
                        trackQuickFilter(activePreset, 'clear');
                        selectPreset(null);
                      }}
                    >
                      {t('General.reset')}
                    </Button>
                  )}
                </HStack>

                <Flex gap={1.5} flexWrap="wrap">
                  {presets.map((preset) => {
                    const meta = LIST_QUICK_FILTER_META[preset];
                    const count = counts[preset];
                    const active = activePreset === preset;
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
                          trackQuickFilter(preset, next ? 'apply' : 'clear');
                          selectPreset(next);
                        }}
                      >
                        <Icon as={LIST_QUICK_FILTER_ICONS[preset]} boxSize={3.5} />
                        <Text as="span">{t(meta.shortLabelKey)}</Text>
                        <Text as="span" opacity={0.65} fontSize="2xs">
                          {count}
                        </Text>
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
                    setIsOpen(false);
                    onOpenModal();
                  }}
                >
                  <BsFilter />
                  {t('Lists.toolbar-advanced-filters')}
                  <ToolbarCountBadge accent={accent} count={serverFilterCount} ml="auto" />
                </Button>
              </VStack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/** The active quick filter, as a chip that clears it. */
export function ActiveQuickFilterPill({
  quickFilters,
  isLoading,
}: {
  quickFilters: QuickFilters;
  isLoading: boolean;
}) {
  const t = useTranslations();
  const { active, select } = quickFilters;
  if (!active) return null;

  const meta = LIST_QUICK_FILTER_META[active];
  return (
    <Button
      size="2xs"
      h="24px"
      flexShrink={0}
      borderRadius="full"
      colorPalette={meta.colorPalette}
      disabled={isLoading}
      onClick={() => {
        trackQuickFilter(active, 'clear');
        select(null);
      }}
    >
      <Icon as={LIST_QUICK_FILTER_ICONS[active]} boxSize={3.5} />
      {t(meta.fullLabelKey)}
      <Icon as={LuX} boxSize={3} />
    </Button>
  );
}
