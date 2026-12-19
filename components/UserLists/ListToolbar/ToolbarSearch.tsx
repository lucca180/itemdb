'use client';

import { useEffect, useRef, useState } from 'react';
import { Flex, Icon, IconButton, Input } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { LuSearch, LuX } from 'react-icons/lu';

/**
 * Collapsible search matching the `SearchList` UX (icon-only until focused or filled),
 * styled to match the 36px `outline` / `whiteAlpha.50` toolbar controls.
 * Preserves `F3` / `Ctrl+F` focus and `Escape` clear shortcuts.
 */
export function ToolbarSearch({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const t = useTranslations();
  const placeholder = t('Lists.toolbar-search-placeholder');
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const captureKey = (e: KeyboardEvent) => {
      if (e.key === 'F3' || ((e.ctrlKey || e.metaKey) && e.key === 'f')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        e.preventDefault();
        onChangeRef.current('');
        inputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', captureKey);
    return () => window.removeEventListener('keydown', captureKey);
  }, []);

  // Once the user stops typing, and never with the text itself
  useEffect(() => {
    if (!value.trim()) return;
    const timeout = setTimeout(() => window.umami?.track('list-search'), 1500);
    return () => clearTimeout(timeout);
  }, [value]);

  const expanded = focused || value.length > 0;

  return (
    <Flex
      align="center"
      h="36px"
      borderRadius="md"
      borderWidth="1px"
      borderColor={expanded ? 'whiteAlpha.400' : 'whiteAlpha.200'}
      bg={expanded ? 'blackAlpha.500' : 'whiteAlpha.50'}
      _hover={{ bg: expanded ? 'blackAlpha.500' : 'whiteAlpha.200' }}
      transition="width 0.22s ease, background 0.15s ease, border-color 0.15s ease"
      flex={expanded ? { base: '1 1 0%', md: '0 0 auto' } : '0 0 auto'}
      minW={expanded ? { base: '110px', md: 0 } : '36px'}
      w={expanded ? { base: 'auto', md: '190px', xl: '215px' } : '36px'}
      overflow="hidden"
    >
      <IconButton
        size="sm"
        h="34px"
        w="34px"
        minW="34px"
        variant="ghost"
        disabled={disabled}
        aria-label={placeholder}
        title={placeholder}
        onClick={() => inputRef.current?.focus()}
        flexShrink={0}
      >
        <Icon as={LuSearch} boxSize={3.5} color={expanded ? 'gray.200' : 'gray.300'} />
      </IconButton>

      <Input
        ref={inputRef}
        size="sm"
        h="34px"
        variant="flushed"
        border="0"
        outline="none"
        _focusVisible={{ outline: 'none', boxShadow: 'none' }}
        fontSize="xs"
        px={0}
        pr={value ? 0 : 2}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(e.target.value)}
      />

      {value && (
        <IconButton
          size="2xs"
          variant="ghost"
          aria-label={t('General.clear')}
          mr={1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        >
          <Icon as={LuX} boxSize={3} />
        </IconButton>
      )}
    </Flex>
  );
}
