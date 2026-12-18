/* eslint-disable  */
import { Button, CloseButton, Dialog, Flex, Portal } from '@chakra-ui/react';
import SearchFilters from './SearchFilters';
import { SearchFilters as SearchFiltersType, SearchStats } from '../../types';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { countActiveFilters } from '@utils/parseFilters';
import { trackFiltersApply, type FiltersSource } from '@utils/umami';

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
