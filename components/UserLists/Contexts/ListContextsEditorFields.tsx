'use client';

import {
  Badge,
  Box,
  Button,
  Collapsible,
  Flex,
  HStack,
  IconButton,
  Image,
  Input,
  Popover,
  Portal,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LuCheck, LuClipboardPaste, LuPalette, LuSearch, LuX } from 'react-icons/lu';
import type { ItemV2For, ListContext } from '@types';
import {
  LIST_CONTEXT_COLOR_PATTERN,
  contextGroupsItems,
  contextShowsBadge,
  nextListContextMode,
  type ListContextMode,
} from '@utils/list/listContexts';
import { contextTextColor } from '@components/UserLists/Contexts/ListContextPopover';

export const LABEL_SWATCHES = [
  '#2f855a',
  '#2b6cb0',
  '#805ad5',
  '#d53f8c',
  '#b7791f',
  '#c05621',
  '#c53030',
  '#319795',
  '#4a5568',
] as const;

export type LabelSuggestionKind = 'official' | 'trading' | 'seeking' | 'none';

export const QUICK_IDEAS_BY_KIND: Record<LabelSuggestionKind, { label: string; color: string }[]> =
  {
    trading: [
      { label: '2:1 GBC', color: '#2f855a' },
      { label: 'HTPW', color: '#805ad5' },
      { label: 'VHTPW', color: '#d53f8c' },
      { label: 'Side Account', color: '#2b6cb0' },
    ],
    seeking: [
      { label: 'High Priority', color: '#d53f8c' },
      { label: 'HTF', color: '#b7791f' },
      { label: 'Low Priority', color: '#4a5568' },
      { label: 'Casual', color: '#2b6cb0' },
    ],
    none: [
      { label: 'Closet', color: '#805ad5' },
      { label: 'High Priority', color: '#d53f8c' },
      { label: 'Gallery Goal', color: '#2b6cb0' },
      { label: 'Favorites', color: '#b7791f' },
    ],
    official: [
      { label: 'Bonus Prize', color: '#2f855a' },
      { label: 'Prize Shop', color: '#2b6cb0' },
      { label: 'NC Exclusive', color: '#805ad5' },
      { label: 'Daily Prize', color: '#c05621' },
    ],
  };

/** Swatch circles with a tucked-away custom color popover (native color wheel + hex input). */
export function LabelColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const t = useTranslations();
  const normalized = value.trim().toLowerCase();
  const isPreset = LABEL_SWATCHES.some((hex) => hex === normalized);
  const validHex = LIST_CONTEXT_COLOR_PATTERN.test(value.trim());

  return (
    <HStack gap={2} flexWrap="wrap">
      {LABEL_SWATCHES.map((hex) => {
        const selected = normalized === hex;
        return (
          <Flex
            key={hex}
            as="button"
            aria-label={hex}
            w="28px"
            h="28px"
            borderRadius="full"
            alignItems="center"
            justifyContent="center"
            cursor="pointer"
            transition="transform 0.12s ease"
            _hover={{ transform: 'scale(1.1)' }}
            outline={selected ? '2px solid white' : '1px solid rgba(255,255,255,0.16)'}
            outlineOffset={selected ? '2px' : '0px'}
            style={{ background: hex }}
            onClick={() => onChange(hex)}
          >
            {selected && <LuCheck size={14} strokeWidth={3} color={contextTextColor(hex)} />}
          </Flex>
        );
      })}

      <Popover.Root positioning={{ placement: 'bottom-start' }}>
        <Popover.Trigger asChild>
          <Button
            size="xs"
            variant="subtle"
            borderRadius="full"
            px={2.5}
            h="28px"
            borderWidth={!isPreset ? '1px' : undefined}
            borderColor={!isPreset ? 'whiteAlpha.600' : undefined}
          >
            {!isPreset && validHex ? (
              <Box w="10px" h="10px" borderRadius="full" style={{ background: value }} />
            ) : (
              <LuPalette size={13} />
            )}
            {t('Lists.contexts-color-custom')}
          </Button>
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content w="230px" bg="gray.800" borderColor="whiteAlpha.200">
              <Popover.Body p={3}>
                <Stack gap={2.5}>
                  <Text fontSize="xs" fontWeight="semibold" color="gray.300">
                    {t('Lists.contexts-color-custom')}
                  </Text>
                  <HStack gap={2}>
                    <Box
                      as="label"
                      w="34px"
                      h="32px"
                      borderRadius="md"
                      overflow="hidden"
                      borderWidth="1px"
                      borderColor="whiteAlpha.300"
                      flexShrink={0}
                      cursor="pointer"
                      style={{ background: validHex ? value : '#4a5568' }}
                    >
                      <input
                        type="color"
                        value={validHex && value.trim().length === 7 ? value.trim() : '#4a5568'}
                        onChange={(e) => onChange(e.target.value)}
                        style={{ opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                      />
                    </Box>
                    <Input
                      size="sm"
                      variant="subtle"
                      value={value}
                      maxLength={9}
                      placeholder="#805ad5"
                      onChange={(e) => onChange(e.target.value)}
                    />
                  </HStack>
                  {!validHex && (
                    <Text fontSize="xs" color="red.300">
                      {t('Lists.contexts-color-invalid')}
                    </Text>
                  )}
                </Stack>
              </Popover.Body>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
    </HStack>
  );
}

/** Two switches mapping cleanly to `ListContextMode` without allowing both off at once. */
export function LabelDisplayToggles({
  mode,
  onChange,
}: {
  mode: ListContextMode;
  onChange: (next: ListContextMode) => void;
}) {
  const t = useTranslations();
  const showFilter = contextShowsBadge({ mode });
  const showGroup = contextGroupsItems({ mode });

  return (
    <Stack gap={2}>
      <Flex
        justifyContent="space-between"
        alignItems="center"
        gap={3}
        p={2.5}
        borderRadius="md"
        bg="blackAlpha.300"
      >
        <Box>
          <Text fontSize="sm" fontWeight="medium">
            {t('Lists.contexts-display-filter')}
          </Text>
          <Text fontSize="xs" color="gray.400">
            {t('Lists.contexts-display-filter-help')}
          </Text>
        </Box>
        <Switch.Root
          size="sm"
          colorPalette="pink"
          checked={showFilter}
          onCheckedChange={({ checked }) => onChange(nextListContextMode(mode, 'filter', checked))}
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Root>
      </Flex>

      <Flex
        justifyContent="space-between"
        alignItems="center"
        gap={3}
        p={2.5}
        borderRadius="md"
        bg="blackAlpha.300"
      >
        <Box>
          <Text fontSize="sm" fontWeight="medium">
            {t('Lists.contexts-display-group')}
          </Text>
          <Text fontSize="xs" color="gray.400">
            {t('Lists.contexts-display-group-help')}
          </Text>
        </Box>
        <Switch.Root
          size="sm"
          colorPalette="pink"
          checked={showGroup}
          onCheckedChange={({ checked }) => onChange(nextListContextMode(mode, 'group', checked))}
        >
          <Switch.HiddenInput />
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Root>
      </Flex>
    </Stack>
  );
}

/** Visual item grid picker with search, smart filter pills, and tucked-away bulk paste. */
export function LabelVisualItemPicker({
  listItems,
  selectedIds,
  accentColor,
  otherLabelsByItem,
  onChange,
}: {
  listItems: ItemV2For<'card'>[];
  selectedIds: number[];
  accentColor: string;
  otherLabelsByItem: Map<number, ListContext[]>;
  onChange: (nextIds: number[]) => void;
}) {
  const t = useTranslations();
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'selected' | 'unlabeled'>('all');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<{ added: number; missing: string[] } | null>(
    null
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const validAccent = LIST_CONTEXT_COLOR_PATTERN.test(accentColor.trim())
    ? accentColor.trim()
    : LABEL_SWATCHES[0];

  const unlabeledCount = useMemo(
    () =>
      listItems.filter(
        (item) =>
          !selectedSet.has(item.internal_id) &&
          (otherLabelsByItem.get(item.internal_id)?.length ?? 0) === 0
      ).length,
    [listItems, selectedSet, otherLabelsByItem]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listItems.filter((item) => {
      if (filterTab === 'selected' && !selectedSet.has(item.internal_id)) return false;
      if (
        filterTab === 'unlabeled' &&
        (selectedSet.has(item.internal_id) ||
          (otherLabelsByItem.get(item.internal_id)?.length ?? 0) > 0)
      ) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [listItems, search, filterTab, selectedSet, otherLabelsByItem]);

  const toggleItem = (iid: number) => {
    if (selectedSet.has(iid)) {
      onChange(selectedIds.filter((id) => id !== iid));
    } else {
      onChange([...selectedIds, iid]);
    }
  };

  const applyPaste = () => {
    const tokens = pasteText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const found: number[] = [];
    const missing: string[] = [];

    for (const token of tokens) {
      const match = listItems.find(
        (item) =>
          String(item.internal_id) === token || item.name.toLowerCase() === token.toLowerCase()
      );
      if (match) found.push(match.internal_id);
      else missing.push(token);
    }

    onChange([...new Set([...selectedIds, ...found])]);
    setPasteFeedback({ added: found.length, missing });
    if (!missing.length) setPasteText('');
  };

  return (
    <Stack gap={2.5} minH={0} flex="1">
      {/* Search + filter pills */}
      <Flex gap={2} flexWrap="wrap" alignItems="center">
        <Flex position="relative" flex="1" minW="170px">
          <Box
            position="absolute"
            left={2.5}
            top="50%"
            transform="translateY(-50%)"
            color="gray.400"
            pointerEvents="none"
            zIndex={1}
          >
            <LuSearch size={14} />
          </Box>
          <Input
            size="sm"
            variant="subtle"
            pl={8}
            placeholder={t('Lists.contexts-search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <IconButton
              aria-label={t('Lists.contexts-clear-search')}
              size="2xs"
              variant="ghost"
              position="absolute"
              right={1.5}
              top="50%"
              transform="translateY(-50%)"
              onClick={() => setSearch('')}
            >
              <LuX size={12} />
            </IconButton>
          )}
        </Flex>

        <HStack gap={1} flexWrap="wrap">
          <Button
            size="xs"
            borderRadius="full"
            variant={filterTab === 'all' ? 'solid' : 'subtle'}
            colorPalette={filterTab === 'all' ? 'pink' : 'gray'}
            onClick={() => setFilterTab('all')}
          >
            {t('Lists.contexts-items-all', { count: listItems.length })}
          </Button>
          <Button
            size="xs"
            borderRadius="full"
            variant={filterTab === 'selected' ? 'solid' : 'subtle'}
            colorPalette={filterTab === 'selected' ? 'pink' : 'gray'}
            onClick={() => setFilterTab('selected')}
          >
            {t('Lists.contexts-items-selected-tab', { count: selectedIds.length })}
          </Button>
          <Button
            size="xs"
            borderRadius="full"
            variant={filterTab === 'unlabeled' ? 'solid' : 'subtle'}
            colorPalette={filterTab === 'unlabeled' ? 'pink' : 'gray'}
            onClick={() => setFilterTab('unlabeled')}
          >
            {t('Lists.contexts-items-unlabeled', { count: unlabeledCount })}
          </Button>
        </HStack>
      </Flex>

      {/* Visual item grid */}
      <Box overflowY="auto" pr={1} minH={0} flex="1" maxH={{ base: '380px', md: 'none' }}>
        {!filteredItems.length ? (
          <Flex
            direction="column"
            alignItems="center"
            justifyContent="center"
            py={8}
            color="gray.400"
            gap={1}
          >
            <Text fontSize="sm">{t('Lists.contexts-items-empty-filter')}</Text>
            {(search || filterTab !== 'all') && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setFilterTab('all');
                }}
              >
                {t('Lists.contexts-items-show-all')}
              </Button>
            )}
          </Flex>
        ) : (
          <SimpleGrid columns={{ base: 2, sm: 3, md: 4 }} gap={2}>
            {filteredItems.map((item) => {
              const selected = selectedSet.has(item.internal_id);
              const others = otherLabelsByItem.get(item.internal_id) ?? [];

              return (
                <Flex
                  key={item.internal_id}
                  as="button"
                  position="relative"
                  direction="column"
                  alignItems="center"
                  textAlign="center"
                  gap={1.5}
                  p={2}
                  borderRadius="md"
                  cursor="pointer"
                  transition="all 0.12s ease"
                  bg={selected ? 'whiteAlpha.150' : 'blackAlpha.300'}
                  _hover={{ bg: selected ? 'whiteAlpha.200' : 'whiteAlpha.100' }}
                  style={{
                    border: selected
                      ? `1.5px solid ${validAccent}`
                      : '1.5px solid rgba(255,255,255,0.06)',
                  }}
                  onClick={() => toggleItem(item.internal_id)}
                >
                  <Flex
                    position="absolute"
                    top={1.5}
                    right={1.5}
                    w="18px"
                    h="18px"
                    borderRadius="full"
                    alignItems="center"
                    justifyContent="center"
                    style={
                      selected
                        ? {
                            background: validAccent,
                            color: contextTextColor(validAccent),
                          }
                        : {
                            border: '1.5px solid rgba(255,255,255,0.28)',
                            background: 'rgba(0,0,0,0.35)',
                          }
                    }
                  >
                    {selected && <LuCheck size={11} strokeWidth={3} />}
                  </Flex>

                  <Image
                    src={item.image.url}
                    alt={item.name}
                    w="48px"
                    h="48px"
                    borderRadius="sm"
                    objectFit="contain"
                  />

                  <Text
                    fontSize="xs"
                    fontWeight={selected ? 'semibold' : 'normal'}
                    lineClamp={2}
                    lineHeight="1.25"
                    minH="30px"
                  >
                    {item.name}
                  </Text>

                  {others.length > 0 && (
                    <HStack gap={1} flexWrap="wrap" justifyContent="center">
                      {others.slice(0, 2).map((ctx) => (
                        <Badge
                          key={ctx.internal_id}
                          size="xs"
                          fontSize="10px"
                          px={1.5}
                          textTransform="none"
                          maxW="90px"
                          truncate
                          style={{ background: ctx.color }}
                          color={contextTextColor(ctx.color)}
                        >
                          {ctx.badgeText}
                        </Badge>
                      ))}
                      {others.length > 2 && (
                        <Text fontSize="10px" color="gray.400">
                          +{others.length - 2}
                        </Text>
                      )}
                    </HStack>
                  )}
                </Flex>
              );
            })}
          </SimpleGrid>
        )}
      </Box>

      {/* Footer: selection summary + tucked-away paste tool */}
      <Flex
        justifyContent="space-between"
        alignItems="center"
        gap={2}
        flexWrap="wrap"
        pt={1}
        borderTopWidth="1px"
        borderColor="whiteAlpha.100"
      >
        <HStack gap={2}>
          <Text fontSize="xs" color="gray.300" fontWeight="medium">
            {t('Lists.contexts-selected', { count: selectedIds.length })}
          </Text>
          {selectedIds.length > 0 && (
            <Button size="2xs" variant="ghost" color="gray.400" onClick={() => onChange([])}>
              {t('Lists.contexts-items-clear')}
            </Button>
          )}
        </HStack>

        <Button
          size="xs"
          variant="ghost"
          color="gray.300"
          onClick={() => setPasteOpen((prev) => !prev)}
        >
          <LuClipboardPaste size={13} />
          {t('Lists.contexts-paste-toggle')}
        </Button>
      </Flex>

      <Collapsible.Root open={pasteOpen}>
        <Collapsible.Content>
          <Stack gap={2} p={2.5} borderRadius="md" bg="blackAlpha.400">
            <Text fontSize="xs" color="gray.300">
              {t('Lists.contexts-paste-help')}
            </Text>
            <Textarea
              size="xs"
              variant="subtle"
              minH="72px"
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                setPasteFeedback(null);
              }}
            />
            <HStack justifyContent="space-between" flexWrap="wrap">
              <Button
                size="xs"
                colorPalette="pink"
                disabled={!pasteText.trim()}
                onClick={applyPaste}
              >
                {t('Lists.contexts-add-items')}
              </Button>
              {pasteFeedback && (
                <Text
                  fontSize="xs"
                  color={pasteFeedback.missing.length ? 'orange.300' : 'green.300'}
                >
                  {t('Lists.contexts-paste-added', { count: pasteFeedback.added })}
                  {pasteFeedback.missing.length > 0 &&
                    ` · ${t('Lists.contexts-not-found', {
                      items: pasteFeedback.missing.join(', '),
                    })}`}
                </Text>
              )}
            </HStack>
          </Stack>
        </Collapsible.Content>
      </Collapsible.Root>
    </Stack>
  );
}
