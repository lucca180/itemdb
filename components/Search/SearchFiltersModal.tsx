/* eslint-disable  */
import {
  Badge,
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Icon,
  Portal,
  Separator,
  Text,
} from '@chakra-ui/react';
import { LuCheck, LuSparkles } from 'react-icons/lu';
import SearchFilters from './SearchFilters';
import { SearchFilters as SearchFiltersType, SearchStats } from '../../types';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { countActiveFilters } from '@utils/parseFilters';
import { trackFiltersApply, type FiltersSource } from '@utils/umami';
import {
  applyQuickFilterPreset,
  detectActiveQuickFilterPreset,
  LIST_QUICK_FILTER_META,
  type ListQuickFilterCounts,
  type ListQuickFilterPreset,
} from '@utils/list/listQuickFilters';
import { LIST_QUICK_FILTER_ICONS } from '@components/UserLists/listQuickFilterIcons';

export type SearchFilterModalProps = {
  filters: SearchFiltersType;
  stats: SearchStats | null;
  isColorSearch?: boolean;
  onChange?: (filters: SearchFiltersType) => void;
  resetFilters: () => void;
  applyFilters: (newFilters: SearchFiltersType) => void;
  onClose: () => void;
  isOpen?: boolean;
  isLists?: boolean;
  source: FiltersSource;
  /** Optional single-select quick filter presets shown at the top of the modal (used on list pages). */
  quickFilterPresets?: ListQuickFilterPreset[];
  quickFilterCounts?: ListQuickFilterCounts | null;
};

const SearchFilterModal = (props: SearchFilterModalProps) => {
  const t = useTranslations();
  const {
    stats,
    isColorSearch,
    isOpen,
    onClose,
    onChange,
    resetFilters,
    applyFilters,
    isLists,
    source,
    quickFilterPresets,
    quickFilterCounts,
  } = props;

  const [filters, setFilters] = useState<SearchFiltersType>(props.filters);
  // Some pages write the draft back to `props.filters` on every change, so the filters from when
  // the modal opened are kept to know what changed.
  const [initialFilters] = useState<SearchFiltersType>(props.filters);

  useEffect(() => {
    setFilters(props.filters);
  }, [props.filters]);

  const handleChange = (newFilters: SearchFiltersType) => {
    setFilters(newFilters);
    onChange?.(newFilters);
  };

  const applyFiltersAndClose = () => {
    trackFiltersApply(source, initialFilters, filters);
    applyFilters(filters);
    onClose();
  };

  const resetFiltersAndClose = () => {
    resetFilters();
    onClose();
  };

  const activeQuickPreset = detectActiveQuickFilterPreset(filters);

  const handleQuickPresetToggle = (preset: ListQuickFilterPreset) => {
    const nextPreset = activeQuickPreset === preset ? null : preset;
    window.umami?.track('list-quick-filter', {
      preset,
      action: nextPreset ? 'apply' : 'clear',
      source: 'modal',
    });
    handleChange(applyQuickFilterPreset(filters, nextPreset));
  };

  const hasActiveFilters = countActiveFilters(filters) > 0 || countActiveFilters(props.filters) > 0;

  return (
    <Dialog.Root
      open={!!isOpen}
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      placement="center"
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>{t('Search.search-filters')}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body>
              {quickFilterPresets && quickFilterPresets.length > 0 && (
                <Box mb={3}>
                  <Box
                    p={3}
                    borderRadius="md"
                    bg="blackAlpha.400"
                    borderWidth="1px"
                    borderColor="whiteAlpha.200"
                  >
                    <HStack gap={1.5} mb={2}>
                      <Icon as={LuSparkles} color="yellow.300" boxSize={3.5} />
                      <Text
                        fontSize="xs"
                        fontWeight="bold"
                        textTransform="uppercase"
                        letterSpacing="0.05em"
                        color="gray.200"
                      >
                        {t('Lists.quick-filters')}
                      </Text>
                    </HStack>

                    <Flex gap={1.5} flexWrap="wrap">
                      {quickFilterPresets.map((preset) => {
                        const meta = LIST_QUICK_FILTER_META[preset];
                        const count = quickFilterCounts?.[preset];
                        const active = activeQuickPreset === preset;
                        return (
                          <Button
                            key={preset}
                            size="xs"
                            borderRadius="full"
                            variant={active ? 'solid' : 'outline'}
                            colorPalette={active ? meta.colorPalette : 'gray'}
                            borderColor={active ? undefined : 'whiteAlpha.300'}
                            onClick={() => handleQuickPresetToggle(preset)}
                          >
                            <Icon
                              as={active ? LuCheck : LIST_QUICK_FILTER_ICONS[preset]}
                              boxSize={3.5}
                            />
                            {t(meta.fullLabelKey)}
                            {typeof count === 'number' && (
                              <Badge
                                size="xs"
                                variant="subtle"
                                colorPalette={meta.colorPalette}
                                bg={active ? 'blackAlpha.300' : undefined}
                                color={active ? 'inherit' : undefined}
                              >
                                {count}
                              </Badge>
                            )}
                          </Button>
                        );
                      })}
                    </Flex>
                  </Box>
                  <Separator mt={3} borderColor="whiteAlpha.200" />
                </Box>
              )}

              <SearchFilters
                source={source}
                onChange={handleChange}
                isLists={isLists}
                filters={filters}
                stats={stats}
                isColorSearch={isColorSearch}
              />
            </Dialog.Body>
            <Dialog.Footer as={Flex} gap={3}>
              <Button
                variant="outline"
                onClick={resetFiltersAndClose}
                disabled={!hasActiveFilters}
                colorPalette="gray"
                size="sm"
              >
                {t('General.reset')}
              </Button>
              <Button
                variant="outline"
                colorPalette="green"
                size="sm"
                onClick={applyFiltersAndClose}
              >
                {t('Search.apply-filters')}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

export default SearchFilterModal;
