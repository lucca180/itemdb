'use client';

import { Box, Button, Menu, Portal, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { AiOutlineArrowUp } from 'react-icons/ai';
import { ChevronDownIcon } from '@utils/theme/chakraIcons';

/** Uniform `size="sm"` sort menu matching the 36px height of Search, Filters, and View. */
export function ToolbarSort({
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
    // picking the current sort again flips its direction
    const flippedDir = sortDir === 'asc' ? 'desc' : 'asc';
    const dir = val === sortBy ? flippedDir : sortDir;

    window.umami?.track('list-sort', { label: val, dir });
    onClick(val, dir);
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
