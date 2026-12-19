'use client';

import {
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Collapsible,
  Field,
  Flex,
  HStack,
  Input,
  Link,
  NativeSelect,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { memo, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  LuArrowLeftRight,
  LuCheck,
  LuChevronDown,
  LuEyeOff,
  LuGlobe,
  LuHeart,
  LuLink,
  LuLock,
  LuSparkles,
  LuStar,
  LuWandSparkles,
} from 'react-icons/lu';
import type { UserList } from '@types';
import { LIST_CONTEXT_COLOR_PATTERN } from '@utils/list/listContexts';
import {
  MAX_SERIES_DATE,
  MIN_SERIES_DATE,
  isSeriesDateInputValid,
  seriesDay,
} from '@utils/list/seriesDates';
import { contextTextColor } from '@components/UserLists/Contexts/ListContextPopover';
import { CustomColorPopover } from '@components/Input/CustomColorPopover';
import UserListCard from '@components/UserLists/ListCard';

export type EditableList = Partial<
  Omit<UserList, 'officialTag'> & {
    officialTag: string | string[];
    seoTitle: string;
    seoDescription: string;
  }
>;

export const DEFAULT_LIST_COLORS = [
  '#FF6900',
  '#FCB900',
  '#7BDCB5',
  '#00D084',
  '#8ED1FC',
  '#0693E3',
  '#ABB8C3',
  '#EB144C',
  '#F78DA7',
  '#9900EF',
];

export function isValidHttpUrl(string?: string | null) {
  if (!string) return false;

  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildPreviewUserList(list: EditableList, fallbackName: string): UserList {
  const rawColor = list.colorHex?.trim() ?? '';
  const safeColor = LIST_CONTEXT_COLOR_PATTERN.test(rawColor) ? rawColor : '#4A5568';

  return {
    internal_id: list.internal_id ?? 0,
    name: list.name?.trim() || fallbackName,
    description: list.description || null,
    coverURL: isValidHttpUrl(list.coverURL) ? (list.coverURL ?? null) : null,
    colorHex: safeColor,
    purpose: list.purpose ?? 'none',
    official: !!list.official,
    visibility: list.visibility ?? 'public',
    owner: list.owner ?? {
      id: '',
      username: '',
      neopetsUser: null,
      lastSeen: '',
    },
    createdAt: list.createdAt ?? '',
    updatedAt: list.updatedAt ?? '',
    sortBy: list.sortBy ?? 'name',
    sortDir: list.sortDir ?? 'asc',
    order: list.order ?? 0,
    dynamicType: list.dynamicType ?? null,
    lastSync: list.lastSync ?? null,
    linkedListId: list.linkedListId ?? null,
    canBeLinked: list.canBeLinked ?? true,
    groupByContext: list.groupByContext ?? false,
    officialTag: Array.isArray(list.officialTag) ? list.officialTag : [],
    userTag: list.userTag ?? null,
    slug: list.slug ?? null,
    seriesType: list.seriesType ?? null,
    seriesStart: list.seriesStart ?? null,
    seriesEnd: list.seriesEnd ?? null,
    itemCount: list.itemCount ?? 0,
    highlight: list.highlight ?? null,
    highlightText: list.highlightText ?? null,
  };
}

/** Authentic preview using the site's actual `UserListCard`. */
const RealListCardPreview = memo(function RealListCardPreview({
  list,
  fallbackName,
}: {
  list: EditableList;
  fallbackName: string;
}) {
  return (
    <Center py={1} pr="20px">
      <UserListCard list={buildPreviewUserList(list, fallbackName)} disableLink isSmall />
    </Center>
  );
});

function ColorSwatchButton({
  hex,
  selected,
  onClick,
}: {
  hex: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <Flex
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
      onClick={onClick}
    >
      {selected && <LuCheck size={14} strokeWidth={3} color={contextTextColor(hex)} />}
    </Flex>
  );
}

/** Tab 1 — General: Name, Description, Purpose, Visibility. */
export function ListGeneralTab({
  list,
  nameInvalid,
  onChange,
}: {
  list: EditableList;
  nameInvalid: boolean;
  onChange: (updater: (prev: EditableList) => EditableList) => void;
}) {
  const t = useTranslations();
  const purposeLabelId = useId();
  const visibilityLabelId = useId();
  const purpose = list.purpose ?? 'none';
  const visibility = list.visibility ?? 'public';

  const purposeOptions: {
    value: UserList['purpose'];
    label: string;
    desc: string;
    icon: typeof LuEyeOff;
  }[] = [
    {
      value: 'none',
      label: t('Lists.none'),
      desc: t('Lists.edit-modal-purpose-none-desc'),
      icon: LuEyeOff,
    },
    {
      value: 'seeking',
      label: t('Lists.contexts-purpose-seeking'),
      desc: t('Lists.edit-modal-purpose-seeking-desc'),
      icon: LuHeart,
    },
    {
      value: 'trading',
      label: t('Lists.contexts-purpose-trading'),
      desc: t('Lists.edit-modal-purpose-trading-desc'),
      icon: LuArrowLeftRight,
    },
  ];

  const visibilityOptions: {
    value: UserList['visibility'];
    label: string;
    desc: string;
    icon: typeof LuGlobe;
  }[] = [
    {
      value: 'public',
      label: t('General.public'),
      desc: t('Lists.edit-modal-visibility-public-desc'),
      icon: LuGlobe,
    },
    {
      value: 'unlisted',
      label: t('General.unlisted'),
      desc: t('Lists.edit-modal-visibility-unlisted-desc'),
      icon: LuLink,
    },
    {
      value: 'private',
      label: t('General.private'),
      desc: t('Lists.edit-modal-visibility-private-desc'),
      icon: LuLock,
    },
  ];

  return (
    <Stack gap={4}>
      <Field.Root required invalid={nameInvalid}>
        <Field.Label fontSize="sm" color="gray.200">
          {t('ItemPage.list-name')}
        </Field.Label>
        <Input
          size="sm"
          variant="subtle"
          name="name"
          value={list.name ?? ''}
          onChange={(e) => onChange((prev) => ({ ...prev, name: e.target.value }))}
        />
        {nameInvalid ? (
          <Field.ErrorText>{t('Lists.edit-modal-name-numeric-error')}</Field.ErrorText>
        ) : (
          <Field.HelperText fontSize="xs">{t('General.required')}</Field.HelperText>
        )}
      </Field.Root>

      <Field.Root>
        <Field.Label fontSize="sm" color="gray.200">
          {t('General.description')}
        </Field.Label>
        <Textarea
          size="sm"
          variant="subtle"
          name="description"
          minH="84px"
          value={list.description ?? ''}
          onChange={(e) => onChange((prev) => ({ ...prev, description: e.target.value }))}
        />
        <Field.HelperText fontSize="xs">
          {t.rich('Lists.markdown-tip', {
            Link: (children) => (
              <Link href="https://commonmark.org/help/" color="gray.300" target="_blank">
                {children}
              </Link>
            ),
            Small: (children) => <Text display="inline">{children}</Text>,
          })}
        </Field.HelperText>
      </Field.Root>

      <Field.Root>
        <Field.Label id={purposeLabelId} fontSize="sm" color="gray.200">
          {t('Lists.purpose')}
        </Field.Label>
        <Stack gap={1.5} w="100%">
          <SimpleGrid columns={3} gap={2} role="group" aria-labelledby={purposeLabelId}>
            {purposeOptions.map(({ value, label, desc, icon: Icon }) => {
              const active = purpose === value;
              return (
                <Flex
                  key={value}
                  as="button"
                  aria-pressed={active}
                  direction="column"
                  alignItems="flex-start"
                  gap={0.5}
                  p={2.5}
                  borderRadius="md"
                  textAlign="left"
                  cursor="pointer"
                  bg={active ? 'whiteAlpha.200' : 'blackAlpha.300'}
                  borderWidth="1px"
                  borderColor={active ? 'whiteAlpha.600' : 'whiteAlpha.100'}
                  _hover={{ bg: active ? 'whiteAlpha.200' : 'whiteAlpha.100' }}
                  onClick={() => onChange((prev) => ({ ...prev, purpose: value }))}
                >
                  <HStack gap={1.5} color={active ? 'white' : 'gray.300'}>
                    <Icon size={13} />
                    <Text fontSize="xs" fontWeight="semibold">
                      {label}
                    </Text>
                  </HStack>
                  <Text fontSize="11px" color="gray.400" lineHeight="1.25">
                    {desc}
                  </Text>
                </Flex>
              );
            })}
          </SimpleGrid>
          {purpose !== 'none' && (
            <Text fontSize="xs" color="gray.400">
              {t('Lists.seeking-trading-msg')}
            </Text>
          )}
        </Stack>
      </Field.Root>

      <Field.Root>
        <Field.Label id={visibilityLabelId} fontSize="sm" color="gray.200">
          {t('General.visibility')}
        </Field.Label>
        <SimpleGrid columns={3} gap={2} w="100%" role="group" aria-labelledby={visibilityLabelId}>
          {visibilityOptions.map(({ value, label, desc, icon: Icon }) => {
            const active = visibility === value;
            return (
              <Flex
                key={value}
                as="button"
                aria-pressed={active}
                direction="column"
                alignItems="flex-start"
                gap={0.5}
                p={2.5}
                borderRadius="md"
                textAlign="left"
                cursor="pointer"
                bg={active ? 'whiteAlpha.200' : 'blackAlpha.300'}
                borderWidth="1px"
                borderColor={active ? 'whiteAlpha.600' : 'whiteAlpha.100'}
                _hover={{ bg: active ? 'whiteAlpha.200' : 'whiteAlpha.100' }}
                onClick={() => onChange((prev) => ({ ...prev, visibility: value }))}
              >
                <HStack gap={1.5} color={active ? 'white' : 'gray.300'}>
                  <Icon size={13} />
                  <Text fontSize="xs" fontWeight="semibold">
                    {label}
                  </Text>
                </HStack>
                <Text fontSize="11px" color="gray.400" lineHeight="1.25">
                  {desc}
                </Text>
              </Flex>
            );
          })}
        </SimpleGrid>
      </Field.Root>
    </Stack>
  );
}

/** Tab 2 — Appearance: real UserListCard preview, Cover URL, separated cover & default swatches. */
export function ListAppearanceTab({
  list,
  colorInvalid,
  coverPalette,
  loadingPalette,
  onLoadCoverPalette,
  onClearCoverPalette,
  onChange,
}: {
  list: EditableList;
  colorInvalid: boolean;
  coverPalette: string[];
  loadingPalette: boolean;
  onLoadCoverPalette: () => void;
  onClearCoverPalette: () => void;
  onChange: (updater: (prev: EditableList) => EditableList) => void;
}) {
  const t = useTranslations();
  const colorHex = list.colorHex ?? '';
  const normalizedHex = colorHex.trim().toLowerCase();
  const isPreset =
    DEFAULT_LIST_COLORS.some((hex) => hex.toLowerCase() === normalizedHex) ||
    coverPalette.some((hex) => hex.toLowerCase() === normalizedHex);

  return (
    <Stack gap={4}>
      <RealListCardPreview list={list} fallbackName={t('ItemPage.list-name')} />

      <Field.Root>
        <Field.Label fontSize="sm" color="gray.200">
          {t('Lists.cover-image-url')} (150x150)
        </Field.Label>
        <Input
          size="sm"
          variant="subtle"
          name="coverURL"
          value={list.coverURL ?? ''}
          onChange={(e) => {
            onClearCoverPalette();
            onChange((prev) => ({ ...prev, coverURL: e.target.value }));
          }}
        />
        <Button
          size="xs"
          variant="subtle"
          mt={1.5}
          alignSelf="flex-start"
          loading={loadingPalette}
          disabled={!isValidHttpUrl(list.coverURL)}
          onClick={onLoadCoverPalette}
        >
          <LuWandSparkles size={12} /> {t('Lists.load-cover-image-palette')}
        </Button>
      </Field.Root>

      <Field.Root invalid={colorInvalid}>
        <Field.Label fontSize="sm" color="gray.200">
          {t('General.color')}
        </Field.Label>

        <Stack gap={3} pt={1} w="100%">
          {coverPalette.length > 0 && (
            <Stack
              gap={1.5}
              p={2.5}
              borderRadius="md"
              bg="blackAlpha.300"
              borderWidth="1px"
              borderColor="whiteAlpha.100"
            >
              <Text fontSize="11px" fontWeight="semibold" color="gray.300">
                {t('Lists.edit-modal-cover-colors')}
              </Text>
              <HStack gap={2} flexWrap="wrap">
                {coverPalette.map((hex) => (
                  <ColorSwatchButton
                    key={hex}
                    hex={hex}
                    selected={normalizedHex === hex.toLowerCase()}
                    onClick={() => onChange((prev) => ({ ...prev, colorHex: hex }))}
                  />
                ))}
              </HStack>
            </Stack>
          )}

          <Stack gap={2}>
            {coverPalette.length > 0 && (
              <Text fontSize="11px" fontWeight="semibold" color="gray.400">
                {t('Lists.edit-modal-default-colors')}
              </Text>
            )}
            <HStack gap={3} alignItems="center" flexWrap="wrap">
              <SimpleGrid columns={5} gap={2} w="fit-content">
                {DEFAULT_LIST_COLORS.map((hex) => (
                  <ColorSwatchButton
                    key={hex}
                    hex={hex}
                    selected={normalizedHex === hex.toLowerCase()}
                    onClick={() => onChange((prev) => ({ ...prev, colorHex: hex }))}
                  />
                ))}
              </SimpleGrid>

              <CustomColorPopover
                value={colorHex}
                isPreset={isPreset}
                onCommit={(hex) => onChange((prev) => ({ ...prev, colorHex: hex }))}
              />
            </HStack>
          </Stack>
        </Stack>

        <Field.ErrorText>{t('Lists.contexts-color-invalid')}</Field.ErrorText>
        <Field.HelperText fontSize="xs">{t('Lists.color-helper')}</Field.HelperText>
      </Field.Root>
    </Stack>
  );
}

/** Tab 3 — Organization: Sort + Direction, Group Tag, Switches, and collapsible Highlights. */
export function ListOrganizationTab({
  list,
  showGroupByLabel,
  onChange,
}: {
  list: EditableList;
  showGroupByLabel: boolean;
  onChange: (updater: (prev: EditableList) => EditableList) => void;
}) {
  const t = useTranslations();
  const groupByLabelId = useId();
  const canBeLinkedLabelId = useId();
  const hasHighlights = !!(list.highlight?.trim() || list.highlightText?.trim());
  const [highlightsOpen, setHighlightsOpen] = useState(hasHighlights);

  const canBeLinkedChecked = String(list.canBeLinked ?? true) === 'true';
  const groupByContextChecked = String(list.groupByContext ?? false) === 'true';

  return (
    <Stack gap={4}>
      <SimpleGrid columns={{ base: 1, sm: 2 }} gap={3}>
        <Field.Root>
          <Field.Label fontSize="sm" color="gray.200">
            {t('Lists.default-sorting')}
          </Field.Label>
          <NativeSelect.Root size="sm" variant="subtle">
            <NativeSelect.Field
              name="sortBy"
              value={list.sortBy ?? 'name'}
              onChange={(e) => onChange((prev) => ({ ...prev, sortBy: e.target.value }))}
            >
              <option value="name">{t('General.name')}</option>
              <option value="price">{t('General.price')}</option>
              <option value="rarity">{t('General.rarity')}</option>
              <option value="color">{t('General.color')}</option>
              <option value="custom">{t('General.custom')}</option>
              <option value="addedAt">{t('General.added-at')}</option>
              <option value="faerieFest">{t('General.recycling-points')}</option>
              <option value="item_id">{t('General.item-id')}</option>
              <option value="quantity">{t('General.quantity')}</option>
              <option value="price_qty">{t('SortTypes.price-quantity')}</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          {list.sortBy === 'custom' && (
            <Field.HelperText fontSize="xs">{t('Lists.custom-sort-msg')}</Field.HelperText>
          )}
        </Field.Root>

        <Field.Root>
          <Field.Label fontSize="sm" color="gray.200">
            {t('General.sort-direction')}
          </Field.Label>
          <NativeSelect.Root size="sm" variant="subtle">
            <NativeSelect.Field
              name="sortDir"
              value={list.sortDir ?? 'asc'}
              onChange={(e) => onChange((prev) => ({ ...prev, sortDir: e.target.value }))}
            >
              <option value="asc">{t('General.ascending')}</option>
              <option value="desc">{t('General.descending')}</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Field.Root>
      </SimpleGrid>

      <Field.Root>
        <Field.Label fontSize="sm" color="gray.200">
          {t('Lists.group-tag')}
        </Field.Label>
        <Input
          size="sm"
          variant="subtle"
          name="userTag"
          value={list.userTag ?? ''}
          onChange={(e) => onChange((prev) => ({ ...prev, userTag: e.target.value }))}
        />
        <Field.HelperText fontSize="xs">{t('Lists.group-tag-help')}</Field.HelperText>
      </Field.Root>

      <Stack gap={2}>
        {showGroupByLabel && (
          <Flex
            justifyContent="space-between"
            alignItems="center"
            gap={3}
            p={2.5}
            borderRadius="md"
            bg="blackAlpha.300"
          >
            <Box>
              <Text id={groupByLabelId} fontSize="sm" fontWeight="medium">
                {t('Lists.contexts-group-default')}
              </Text>
              <Text fontSize="xs" color="gray.400">
                {t('Lists.contexts-group-default-help')}
              </Text>
            </Box>
            <Switch.Root
              size="sm"
              ids={{ label: groupByLabelId }}
              checked={groupByContextChecked}
              onCheckedChange={({ checked }) =>
                onChange((prev) => ({ ...prev, groupByContext: checked }))
              }
            >
              <Switch.HiddenInput />
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Root>
          </Flex>
        )}

        <Flex
          justifyContent="space-between"
          alignItems="center"
          gap={3}
          p={2.5}
          borderRadius="md"
          bg="blackAlpha.300"
        >
          <Box>
            <Text id={canBeLinkedLabelId} fontSize="sm" fontWeight="medium">
              {t('Lists.can-be-linked')}
            </Text>
            <Text fontSize="xs" color="gray.400">
              {t.rich('Lists.can-be-linked-help', {
                Link: (children) => (
                  <Link
                    href="/articles/checklists-and-dynamic-lists"
                    target="_blank"
                    color="whiteAlpha.800"
                  >
                    {children}
                  </Link>
                ),
              })}
            </Text>
          </Box>
          <Switch.Root
            size="sm"
            ids={{ label: canBeLinkedLabelId }}
            checked={canBeLinkedChecked}
            onCheckedChange={({ checked }) =>
              onChange((prev) => ({ ...prev, canBeLinked: checked }))
            }
          >
            <Switch.HiddenInput />
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Root>
        </Flex>
      </Stack>

      {/* Collapsible Highlights section */}
      <Box borderWidth="1px" borderColor="whiteAlpha.150" borderRadius="md" overflow="hidden">
        <Flex
          as="button"
          w="100%"
          px={3}
          py={2.5}
          alignItems="center"
          justifyContent="space-between"
          bg="blackAlpha.300"
          _hover={{ bg: 'whiteAlpha.100' }}
          cursor="pointer"
          onClick={() => setHighlightsOpen((prev) => !prev)}
        >
          <HStack gap={2}>
            <LuStar size={13} />
            <Text fontSize="xs" fontWeight="semibold" color="gray.200">
              {t('Lists.edit-modal-highlights-section')}
            </Text>
            {hasHighlights && (
              <Badge size="xs" colorPalette="gray" variant="subtle">
                {t('Lists.edit-modal-configured')}
              </Badge>
            )}
          </HStack>
          <Box
            color="gray.400"
            transform={highlightsOpen ? 'rotate(180deg)' : undefined}
            transition="transform 0.15s ease"
          >
            <LuChevronDown size={15} />
          </Box>
        </Flex>

        <Collapsible.Root open={highlightsOpen}>
          <Collapsible.Content>
            <Stack gap={3} p={3} bg="blackAlpha.200">
              <Field.Root>
                <Field.Label fontSize="sm" color="gray.200">
                  {t('Lists.highlights-title')}
                </Field.Label>
                <Input
                  size="sm"
                  variant="subtle"
                  name="highlight"
                  value={list.highlight ?? ''}
                  onChange={(e) => onChange((prev) => ({ ...prev, highlight: e.target.value }))}
                />
                <Field.HelperText fontSize="xs">
                  {t('Lists.highlights-title-help')}
                </Field.HelperText>
              </Field.Root>

              <Field.Root>
                <Field.Label fontSize="sm" color="gray.200">
                  {t('Lists.highlights-description')}
                </Field.Label>
                <Textarea
                  size="sm"
                  variant="subtle"
                  name="highlightText"
                  minH="74px"
                  value={list.highlightText ?? ''}
                  onChange={(e) => onChange((prev) => ({ ...prev, highlightText: e.target.value }))}
                />
                <Field.HelperText fontSize="xs">
                  {t.rich('Lists.markdown-tip', {
                    Link: (children) => (
                      <Link href="https://commonmark.org/help/" color="gray.300" target="_blank">
                        {children}
                      </Link>
                    ),
                    Small: (children) => <Text display="inline">{children}</Text>,
                  })}
                </Field.HelperText>
              </Field.Root>
            </Stack>
          </Collapsible.Content>
        </Collapsible.Root>
      </Box>
    </Stack>
  );
}

/** Tab 4 (Admins only) — Official checkbox, Official Tag, Series Type/Dates (edit only), and SEO. */
export function ListOfficialTab({
  list,
  isEditing,
  onChange,
}: {
  list: EditableList;
  isEditing: boolean;
  onChange: (updater: (prev: EditableList) => EditableList) => void;
}) {
  const t = useTranslations();
  const [seoOpen, setSeoOpen] = useState(false);
  const hasSeo = !!(list.seoTitle?.trim() || list.seoDescription?.trim());

  return (
    <Stack gap={4}>
      <Checkbox.Root
        checked={!!list.official}
        onCheckedChange={({ checked }) => onChange((prev) => ({ ...prev, official: !!checked }))}
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label>
          <Badge colorPalette="blue">✓ {t('General.official')}</Badge>
        </Checkbox.Label>
      </Checkbox.Root>

      {list.official && (
        <Stack gap={3.5}>
          <Field.Root>
            <Field.Label fontSize="sm" color="gray.200">
              {t('Lists.official-tag')}
            </Field.Label>
            <Input
              size="sm"
              variant="subtle"
              name="officialTag"
              value={
                Array.isArray(list.officialTag)
                  ? list.officialTag.join(', ')
                  : (list.officialTag ?? '')
              }
              onChange={(e) => onChange((prev) => ({ ...prev, officialTag: e.target.value }))}
            />
          </Field.Root>

          {isEditing && (
            <>
              <Field.Root>
                <Field.Label fontSize="sm" color="gray.200">
                  Series Type
                </Field.Label>
                <NativeSelect.Root size="sm" variant="subtle">
                  <NativeSelect.Field
                    name="seriesType"
                    value={list.seriesType ?? 'none'}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        seriesType: e.target.value as UserList['seriesType'],
                      }))
                    }
                  >
                    <option value="none">None</option>
                    <option value="listCreation">List Creation</option>
                    <option value="itemAddition">Item Addition</option>
                    <option value="listDates">Series Dates</option>
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>

              {list.seriesType === 'listDates' && (
                <SimpleGrid columns={{ base: 1, sm: 2 }} gap={3}>
                  <Field.Root invalid={!isSeriesDateInputValid(list.seriesStart)}>
                    <Field.Label fontSize="xs" color="gray.300">
                      Series Start
                    </Field.Label>
                    <Input
                      size="sm"
                      variant="subtle"
                      type="date"
                      name="seriesStart"
                      min={MIN_SERIES_DATE}
                      max={MAX_SERIES_DATE}
                      value={list.seriesStart?.split('T')[0] ?? ''}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, seriesStart: e.target.value }))
                      }
                    />
                    <Field.ErrorText>{t('Lists.series-dates-invalid')}</Field.ErrorText>
                  </Field.Root>

                  <Field.Root invalid={!isSeriesDateInputValid(list.seriesEnd)}>
                    <Field.Label fontSize="xs" color="gray.300">
                      Series End
                    </Field.Label>
                    <Input
                      size="sm"
                      variant="subtle"
                      type="date"
                      name="seriesEnd"
                      min={seriesDay(list.seriesStart) ?? MIN_SERIES_DATE}
                      max={MAX_SERIES_DATE}
                      value={list.seriesEnd?.split('T')[0] ?? ''}
                      onChange={(e) => onChange((prev) => ({ ...prev, seriesEnd: e.target.value }))}
                    />
                    <Field.ErrorText>{t('Lists.series-dates-invalid')}</Field.ErrorText>
                  </Field.Root>
                </SimpleGrid>
              )}
            </>
          )}

          <Box borderWidth="1px" borderColor="whiteAlpha.150" borderRadius="md" overflow="hidden">
            <Flex
              as="button"
              w="100%"
              px={3}
              py={2}
              alignItems="center"
              justifyContent="space-between"
              bg="blackAlpha.300"
              _hover={{ bg: 'whiteAlpha.100' }}
              cursor="pointer"
              onClick={() => setSeoOpen((prev) => !prev)}
            >
              <HStack gap={2}>
                <LuSparkles size={12} />
                <Text fontSize="xs" fontWeight="semibold" color="gray.200">
                  SEO
                </Text>
                {hasSeo && (
                  <Badge size="xs" colorPalette="purple" variant="subtle">
                    {t('Lists.edit-modal-configured')}
                  </Badge>
                )}
              </HStack>
              <Box
                color="gray.400"
                transform={seoOpen ? 'rotate(180deg)' : undefined}
                transition="transform 0.15s ease"
              >
                <LuChevronDown size={14} />
              </Box>
            </Flex>

            <Collapsible.Root open={seoOpen}>
              <Collapsible.Content>
                <Stack gap={3} p={3} bg="blackAlpha.200">
                  <Field.Root>
                    <Field.Label fontSize="xs" color="gray.300">
                      {t('Lists.seo-title')}
                    </Field.Label>
                    <Input
                      size="sm"
                      variant="subtle"
                      name="seoTitle"
                      maxLength={255}
                      value={list.seoTitle ?? ''}
                      onChange={(e) => onChange((prev) => ({ ...prev, seoTitle: e.target.value }))}
                    />
                    <Field.HelperText fontSize="xs">{t('Lists.seo-title-helper')}</Field.HelperText>
                  </Field.Root>
                  <Field.Root>
                    <Field.Label fontSize="xs" color="gray.300">
                      {t('Lists.seo-description')}
                    </Field.Label>
                    <Textarea
                      size="sm"
                      variant="subtle"
                      name="seoDescription"
                      minH="68px"
                      value={list.seoDescription ?? ''}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, seoDescription: e.target.value }))
                      }
                    />
                  </Field.Root>
                </Stack>
              </Collapsible.Content>
            </Collapsible.Root>
          </Box>
        </Stack>
      )}
    </Stack>
  );
}
