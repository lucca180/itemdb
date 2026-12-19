'use client';

import {
  Badge,
  Box,
  Button,
  CloseButton,
  Collapsible,
  Dialog,
  Field,
  Flex,
  HStack,
  IconButton,
  Input,
  Portal,
  Stack,
  Tabs,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import axios from 'axios';
import { useTranslations } from 'next-intl';
import {
  LuChevronDown,
  LuGripVertical,
  LuInfo,
  LuLayoutGrid,
  LuPlus,
  LuSave,
  LuSlidersHorizontal,
  LuSparkles,
  LuTrash2,
  LuTriangleAlert,
} from 'react-icons/lu';
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ItemV2For, ListContext, ListItemInfo, UserList } from '@types';
import { useToast } from '@utils/theme/toast';
import {
  LIST_CONTEXT_COLOR_PATTERN,
  MAX_LIST_CONTEXT_BADGE_LENGTH,
  MAX_LIST_CONTEXT_DESCRIPTION_LENGTH,
  MAX_LIST_CONTEXT_TITLE_LENGTH,
  detectLabelPurposeMismatch,
  groupContextsByItem,
  type ListContextFields,
  type ListContextItemDates,
  type ListContextSaveResponse,
} from '@utils/list/listContexts';
import { ListContextPanel } from '@components/UserLists/Contexts/ListContextPopover';
import { ListContextFilterChip } from '@components/UserLists/Contexts/ListContextFilterBar';
import {
  ListContextSeriesDatesFields,
  emptySeriesDatesForm,
  resolveSeriesDatesForm,
} from '@components/UserLists/Contexts/ListContextSeriesDatesFields';
import {
  LABEL_SWATCHES,
  LabelColorPicker,
  LabelDisplayToggles,
  LabelVisualItemPicker,
  QUICK_IDEAS_BY_KIND,
  type LabelSuggestionKind,
} from '@components/UserLists/Contexts/ListContextsEditorFields';

type Form = { id: number | null; badgeText: string; title: string; description: string } & Pick<
  ListContextFields,
  'color' | 'mode' | 'itemIids'
>;

const emptyForm = (): Form => ({
  id: null,
  badgeText: '',
  title: '',
  description: '',
  color: LABEL_SWATCHES[0],
  mode: 'both',
  itemIids: [],
});

const toForm = (context: ListContext): Form => ({
  id: context.internal_id,
  badgeText: context.badgeText,
  title: context.title ?? '',
  description: context.description ?? '',
  color: context.color,
  mode: context.mode,
  itemIids: context.itemIids,
});

export type ListContextsEditorModalProps = {
  list: UserList;
  contexts: ListContext[];
  onContextsChange: (contexts: ListContext[]) => void;
  itemInfo: Record<string, ListItemInfo>;
  items: Record<string, ItemV2For<'card'>>;
  /** The page has item edits that weren't saved yet */
  hasUnsavedChanges: boolean;
  /** Series dates changed together with a context */
  onItemDatesChange: (itemDates: ListContextItemDates[]) => void;
  /** Fired when creating the list's first context enabled `groupByContext` by default */
  onGroupByContextEnabled?: () => void;
  onClose: () => void;
};

/** Create, edit, reorder and delete the labels (contexts) of a list. */
export default function ListContextsEditorModal({
  list,
  contexts,
  onContextsChange,
  itemInfo,
  items,
  hasUnsavedChanges,
  onItemDatesChange,
  onGroupByContextEnabled,
  onClose,
}: ListContextsEditorModalProps) {
  const t = useTranslations();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => (contexts[0] ? toForm(contexts[0]) : emptyForm()));
  const [activeTab, setActiveTab] = useState<'details' | 'items'>('details');
  const [datesForm, setDatesForm] = useState(emptySeriesDatesForm);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const apiBase = `/api/v1/lists/${list.official ? 'official' : list.owner.username || 'user'}/${list.internal_id}/contexts`;
  const listPurpose = list.official ? 'none' : list.purpose;
  const suggestionKind: LabelSuggestionKind = list.official ? 'official' : list.purpose;
  const quickIdeas = QUICK_IDEAS_BY_KIND[suggestionKind];

  const listItems = useMemo(
    () =>
      Object.values(itemInfo)
        .map((info) => items[info.item_iid])
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [itemInfo, items]
  );

  const formRows = useMemo(() => {
    const iids = new Set(form.itemIids);
    return Object.values(itemInfo).filter((info) => iids.has(info.item_iid));
  }, [form.itemIids, itemInfo]);

  const datesState = resolveSeriesDatesForm(datesForm, formRows);

  const otherLabelsByItem = useMemo(() => {
    const grouped = groupContextsByItem(contexts);
    const filtered = new Map<number, ListContext[]>();
    for (const [iid, listContexts] of grouped.entries()) {
      filtered.set(
        iid,
        listContexts.filter((ctx) => ctx.internal_id !== form.id)
      );
    }
    return filtered;
  }, [contexts, form.id]);

  /** Opens an existing label or a fresh form; series dates never carry over. */
  const openForm = (next: Form, tab?: 'details' | 'items') => {
    setForm(next);
    setDatesForm(emptySeriesDatesForm());
    setConfirmDelete(null);
    if (tab) setActiveTab(tab);
  };

  const showError = (err: unknown) => {
    console.error(err);
    const message = axios.isAxiosError(err) ? err.response?.data?.error : undefined;
    toast({
      id: 'list-contexts-error',
      title: t('Lists.contexts-error'),
      description: typeof message === 'string' ? message : undefined,
      status: 'error',
    });
  };

  const save = async () => {
    setSaving(true);
    const { id, ...fields } = form;
    const body = {
      ...fields,
      title: fields.title || null,
      description: fields.description || null,
      seriesDates: datesState.change ?? undefined,
    };
    const request = id
      ? axios.patch<ListContextSaveResponse>(`${apiBase}/${id}`, body)
      : axios.post<ListContextSaveResponse>(apiBase, body);

    // React Compiler skips the whole component on try/finally, try without catch, or
    // conditionals/??/?. inside a try: keep only the awaited request in it.
    let saved: ListContextSaveResponse | null = null;
    try {
      saved = (await request).data;
    } catch (err) {
      showError(err);
    }
    setSaving(false);
    if (!saved) return;

    const { itemDates, groupByContextEnabled, ...context } = saved;
    onContextsChange(
      id ? contexts.map((ctx) => (ctx.internal_id === id ? context : ctx)) : [...contexts, context]
    );
    onItemDatesChange(itemDates);
    if (groupByContextEnabled) onGroupByContextEnabled?.();

    toast({ id: 'list-contexts-saved', title: t('Lists.contexts-saved'), status: 'success' });
    openForm(toForm(context));
  };

  const remove = async (id: number) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }

    setSaving(true);
    let deleted = false;
    try {
      await axios.delete(`${apiBase}/${id}`);
      deleted = true;
    } catch (err) {
      showError(err);
    }
    setConfirmDelete(null);
    setSaving(false);
    if (!deleted) return;

    const remaining = contexts.filter((ctx) => ctx.internal_id !== id);
    onContextsChange(remaining);
    if (form.id === id) {
      openForm(remaining[0] ? toForm(remaining[0]) : emptyForm(), 'details');
    }
    toast({ id: 'list-contexts-deleted', title: t('Lists.contexts-deleted'), status: 'success' });
  };

  // saved right away; the order also decides which label leads filter chips and groups
  const reorder = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;

    const from = contexts.findIndex((ctx) => ctx.internal_id === active.id);
    const to = contexts.findIndex((ctx) => ctx.internal_id === over.id);
    if (from < 0 || to < 0) return;

    const previous = contexts;
    const next = arrayMove(contexts, from, to).map((ctx, order) => ({ ...ctx, order }));
    onContextsChange(next);

    setSaving(true);
    const request = axios.patch<ListContext[]>(apiBase, {
      contextIds: next.map((ctx) => ctx.internal_id),
    });
    let saved: ListContext[] | null = null;
    try {
      saved = (await request).data;
    } catch (err) {
      showError(err);
    }
    setSaving(false);

    if (!saved) {
      onContextsChange(previous);
      return;
    }

    onContextsChange(saved);
    toast({
      id: 'list-contexts-order-saved',
      title: t('Lists.contexts-order-saved'),
      status: 'success',
    });
  };

  const validColor = LIST_CONTEXT_COLOR_PATTERN.test(form.color.trim());
  const canSave = !!form.badgeText.trim() && validColor && datesState.isValid && !saving;
  const purposeMismatch = detectLabelPurposeMismatch(listPurpose, form.badgeText);

  const isDirty = useMemo(() => {
    if (!form.id) return !!form.badgeText.trim() || form.itemIids.length > 0;
    const original = contexts.find((ctx) => ctx.internal_id === form.id);
    if (!original) return true;
    const sameItems =
      original.itemIids.length === form.itemIids.length &&
      original.itemIids.every((iid) => form.itemIids.includes(iid));
    return (
      original.badgeText !== form.badgeText ||
      (original.title ?? '') !== form.title ||
      (original.description ?? '') !== form.description ||
      original.color !== form.color ||
      original.mode !== form.mode ||
      !sameItems ||
      (!!list.seriesType && datesForm.mode !== 'keep')
    );
  }, [form, contexts, list.seriesType, datesForm.mode]);

  const activeAdvancedCount =
    (form.title.trim() ? 1 : 0) + (list.seriesType && datesForm.mode !== 'keep' ? 1 : 0);

  const previewContext: ListContext = {
    internal_id: form.id ?? -1,
    list_id: list.internal_id,
    badgeText: form.badgeText.trim() || t('Lists.contexts-badge'),
    title: form.title.trim() || null,
    description: form.description.trim() || null,
    color: validColor ? form.color.trim() : LABEL_SWATCHES[0],
    order: 0,
    mode: form.mode,
    createdAt: '',
    updatedAt: '',
    itemIids: form.itemIids,
  };

  const purposeLabel =
    listPurpose === 'trading'
      ? t('Lists.contexts-purpose-trading')
      : t('Lists.contexts-purpose-seeking');

  return (
    <Dialog.Root
      open
      onOpenChange={(e) => !e.open && onClose()}
      size={{ base: 'full', md: 'xl' }}
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            bg="gray.800"
            maxW={{ md: '960px' }}
            h={{ md: 'min(720px, 88vh)' }}
            borderRadius={{ md: 'l3' }}
          >
            <Dialog.Header borderBottomWidth="1px" borderColor="whiteAlpha.100" py={3}>
              <HStack gap={2} pr={8} flexWrap="wrap">
                <Dialog.Title>{t('Lists.contexts-editor-title')}</Dialog.Title>
                <Badge size="xs" variant="subtle" colorPalette="gray">
                  {contexts.length}
                </Badge>
                {listPurpose !== 'none' && (
                  <Badge
                    size="xs"
                    variant="outline"
                    colorPalette={listPurpose === 'trading' ? 'blue' : 'purple'}
                  >
                    {t('Lists.contexts-purpose-badge', { purpose: purposeLabel })}
                  </Badge>
                )}
              </HStack>
            </Dialog.Header>

            <Dialog.Body
              p={0}
              display="flex"
              flexDirection={{ base: 'column', md: 'row' }}
              minH={0}
            >
              {/* Left slim sidebar */}
              <Stack
                w={{ base: '100%', md: '250px' }}
                flexShrink={0}
                borderRightWidth={{ md: '1px' }}
                borderBottomWidth={{ base: '1px', md: '0' }}
                borderColor="whiteAlpha.100"
                bg="blackAlpha.300"
                p={3}
                gap={2.5}
                minH={0}
              >
                <Button
                  size="sm"
                  colorPalette="pink"
                  variant={form.id === null ? 'solid' : 'subtle'}
                  disabled={saving}
                  onClick={() => openForm(emptyForm(), 'details')}
                >
                  <LuPlus /> {t('Lists.contexts-new')}
                </Button>

                {contexts.length > 1 && (
                  <Text fontSize="11px" color="gray.500">
                    {t('Lists.contexts-reorder-short')}
                  </Text>
                )}

                <Box
                  overflowY="auto"
                  maxH={{ base: '140px', md: 'none' }}
                  flex={{ md: '1' }}
                  minH={0}
                >
                  {!contexts.length ? (
                    <Stack gap={2.5} py={3} px={1}>
                      <Text fontSize="xs" color="gray.400">
                        {t('Lists.contexts-empty-hint')}
                      </Text>
                      <Stack gap={1.5}>
                        <Text fontSize="11px" color="gray.500" fontWeight="semibold">
                          {t('Lists.contexts-quick-ideas')}
                        </Text>
                        <Flex gap={1.5} flexWrap="wrap">
                          {quickIdeas.map((idea) => (
                            <Button
                              key={idea.label}
                              size="2xs"
                              variant="subtle"
                              borderRadius="full"
                              disabled={saving}
                              onClick={() =>
                                openForm(
                                  { ...emptyForm(), badgeText: idea.label, color: idea.color },
                                  'details'
                                )
                              }
                            >
                              <Box
                                w="7px"
                                h="7px"
                                borderRadius="full"
                                style={{ background: idea.color }}
                              />
                              {idea.label}
                            </Button>
                          ))}
                        </Flex>
                      </Stack>
                    </Stack>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={reorder}
                    >
                      <SortableContext
                        items={contexts.map((ctx) => ctx.internal_id)}
                        strategy={verticalListSortingStrategy}
                        disabled={saving}
                      >
                        <Stack gap={1}>
                          {contexts.map((context) => (
                            <SortableSidebarRow
                              key={context.internal_id}
                              context={context}
                              selected={form.id === context.internal_id}
                              dragLabel={t('Lists.contexts-drag', { badge: context.badgeText })}
                              dragDisabled={saving || contexts.length < 2}
                              disabled={saving}
                              onSelect={() => openForm(toForm(context))}
                            />
                          ))}
                        </Stack>
                      </SortableContext>
                    </DndContext>
                  )}
                </Box>
              </Stack>

              {/* Right spacious editor canvas */}
              <Flex flex="1" minW={0} minH={0} direction="column">
                {/* Canvas header with live chip preview + delete */}
                <Flex
                  px={4}
                  py={3}
                  alignItems="center"
                  justifyContent="space-between"
                  gap={3}
                  flexWrap="wrap"
                  borderBottomWidth="1px"
                  borderColor="whiteAlpha.100"
                  bg="blackAlpha.200"
                >
                  <HStack gap={2.5} minW={0} flexWrap="wrap">
                    <Text fontSize="xs" color="gray.400">
                      {form.id
                        ? t('Lists.contexts-editing-prefix')
                        : t('Lists.contexts-new-prefix')}
                    </Text>
                    <ListContextFilterChip
                      context={previewContext}
                      count={form.itemIids.length}
                      isActive
                      interactive={false}
                    />
                    {isDirty && (
                      <Badge size="xs" colorPalette="orange" variant="subtle">
                        {t('Lists.contexts-unsaved')}
                      </Badge>
                    )}
                  </HStack>

                  {form.id !== null && (
                    <Button
                      size="xs"
                      variant={confirmDelete === form.id ? 'solid' : 'ghost'}
                      colorPalette="red"
                      disabled={saving}
                      onClick={() => remove(form.id!)}
                    >
                      <LuTrash2 />
                      {confirmDelete === form.id
                        ? t('Lists.contexts-delete-confirm')
                        : t('General.delete')}
                    </Button>
                  )}
                </Flex>

                {/* Two clean tabs: Details | Items */}
                <Tabs.Root
                  value={activeTab}
                  onValueChange={(e) => setActiveTab(e.value as 'details' | 'items')}
                  variant="line"
                  colorPalette="pink"
                  size="sm"
                  display="flex"
                  flexDirection="column"
                  flex="1"
                  minH={0}
                >
                  <Tabs.List px={4} borderColor="whiteAlpha.100">
                    <Tabs.Trigger value="details">
                      <LuSlidersHorizontal size={13} /> {t('Lists.contexts-tab-details')}
                    </Tabs.Trigger>
                    <Tabs.Trigger value="items">
                      <LuLayoutGrid size={13} />{' '}
                      {t('Lists.contexts-tab-items', { count: form.itemIids.length })}
                    </Tabs.Trigger>
                  </Tabs.List>

                  <Tabs.Content
                    value="details"
                    p={4}
                    overflowY="auto"
                    flex="1"
                    minH={0}
                    _closed={{ display: 'none' }}
                  >
                    <Stack gap={4}>
                      {/* Contextual Trading / Seeking notice */}
                      {listPurpose !== 'none' && (
                        <Flex
                          gap={2.5}
                          p={2.5}
                          borderRadius="md"
                          bg="blue.950/60"
                          borderWidth="1px"
                          borderColor="blue.800/70"
                          alignItems="flex-start"
                        >
                          <Box color="blue.300" mt="2px" flexShrink={0}>
                            <LuInfo size={14} />
                          </Box>
                          <Text fontSize="xs" color="gray.200" lineHeight="1.45">
                            {t.rich(`Lists.contexts-purpose-notice-${listPurpose}`, {
                              b: (chunks) => (
                                <Text as="span" fontWeight="bold" color="white">
                                  {chunks}
                                </Text>
                              ),
                            })}
                          </Text>
                        </Flex>
                      )}

                      {/* Quick-idea suggestions when creating a new label */}
                      {!form.id && !form.badgeText.trim() && contexts.length > 0 && (
                        <HStack gap={1.5} flexWrap="wrap">
                          <HStack gap={1} color="gray.400" fontSize="xs">
                            <LuSparkles size={12} />
                            <Text>{t('Lists.contexts-suggestions')}</Text>
                          </HStack>
                          {quickIdeas.map((idea) => (
                            <Button
                              key={idea.label}
                              size="2xs"
                              variant="subtle"
                              borderRadius="full"
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  badgeText: idea.label,
                                  color: idea.color,
                                }))
                              }
                            >
                              <Box
                                w="7px"
                                h="7px"
                                borderRadius="full"
                                style={{ background: idea.color }}
                              />
                              {idea.label}
                            </Button>
                          ))}
                        </HStack>
                      )}

                      <Field.Root required>
                        <Flex justifyContent="space-between" w="100%">
                          <Field.Label fontSize="sm">{t('Lists.contexts-badge')}</Field.Label>
                          <Text fontSize="xs" color="gray.500">
                            {form.badgeText.length}/{MAX_LIST_CONTEXT_BADGE_LENGTH}
                          </Text>
                        </Flex>
                        <Input
                          size="sm"
                          variant="subtle"
                          placeholder={t(`Lists.contexts-badge-placeholder-${suggestionKind}`)}
                          maxLength={MAX_LIST_CONTEXT_BADGE_LENGTH}
                          value={form.badgeText}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, badgeText: e.target.value }))
                          }
                        />

                        {/* Non-blocking opposite-purpose warning */}
                        {purposeMismatch && (
                          <Flex
                            mt={2}
                            gap={2.5}
                            p={2.5}
                            borderRadius="md"
                            bg="orange.950/70"
                            borderWidth="1px"
                            borderColor="orange.600/70"
                            alignItems="flex-start"
                            w="100%"
                          >
                            <Box color="orange.300" mt="2px" flexShrink={0}>
                              <LuTriangleAlert size={15} />
                            </Box>
                            <Text fontSize="xs" color="orange.100" lineHeight="1.45">
                              {t.rich('Lists.contexts-purpose-mismatch', {
                                current: t(`Lists.contexts-purpose-${purposeMismatch.current}`),
                                opposite: t(`Lists.contexts-purpose-${purposeMismatch.opposite}`),
                                label: form.badgeText.trim(),
                                b: (chunks) => (
                                  <Text as="span" fontWeight="bold" color="orange.200">
                                    {chunks}
                                  </Text>
                                ),
                              })}
                            </Text>
                          </Flex>
                        )}
                      </Field.Root>

                      <Field.Root invalid={!validColor}>
                        <Field.Label fontSize="sm">{t('Lists.contexts-color')}</Field.Label>
                        <LabelColorPicker
                          value={form.color}
                          onChange={(color) => setForm((prev) => ({ ...prev, color }))}
                        />
                      </Field.Root>

                      <Field.Root>
                        <Field.Label fontSize="sm">
                          {t('Lists.contexts-description')}{' '}
                          <Text as="span" color="gray.500" fontWeight="normal">
                            {t('Lists.contexts-optional')}
                          </Text>
                        </Field.Label>
                        <Textarea
                          size="sm"
                          variant="subtle"
                          minH="78px"
                          placeholder={t('Lists.contexts-description-placeholder')}
                          maxLength={MAX_LIST_CONTEXT_DESCRIPTION_LENGTH}
                          value={form.description}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, description: e.target.value }))
                          }
                        />
                        <Field.HelperText fontSize="xs">
                          {t('Lists.contexts-description-help')}
                        </Field.HelperText>
                      </Field.Root>

                      {/* Live detail card preview when note or custom title is filled */}
                      {(form.description.trim() || form.title.trim()) && (
                        <Stack gap={1.5}>
                          <Text fontSize="xs" color="gray.400" fontWeight="semibold">
                            {t('Lists.contexts-preview')}
                          </Text>
                          <Box
                            p={3}
                            borderRadius="md"
                            bg="gray.900"
                            style={{ borderLeft: `3px solid ${previewContext.color}` }}
                          >
                            <ListContextPanel context={previewContext} />
                          </Box>
                        </Stack>
                      )}

                      <Stack gap={1.5}>
                        <Text fontSize="sm" fontWeight="medium">
                          {t('Lists.contexts-display-heading')}
                        </Text>
                        <LabelDisplayToggles
                          mode={form.mode}
                          onChange={(mode) => setForm((prev) => ({ ...prev, mode }))}
                        />
                      </Stack>

                      {/* Collapsible Advanced options: optional full title + series dates */}
                      <Box
                        borderWidth="1px"
                        borderColor={datesState.isValid ? 'whiteAlpha.150' : 'red.500'}
                        borderRadius="md"
                        overflow="hidden"
                      >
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
                          onClick={() => setAdvancedOpen((prev) => !prev)}
                        >
                          <HStack gap={2}>
                            <Text fontSize="xs" fontWeight="semibold" color="gray.200">
                              {t('Lists.contexts-advanced')}
                            </Text>
                            {activeAdvancedCount > 0 && (
                              <Badge size="xs" colorPalette="pink" variant="subtle">
                                {t('Lists.contexts-advanced-active', {
                                  count: activeAdvancedCount,
                                })}
                              </Badge>
                            )}
                            {list.seriesType && (
                              <Badge size="xs" colorPalette="purple" variant="outline">
                                <LuSparkles size={10} /> {t('Lists.contexts-official-badge')}
                              </Badge>
                            )}
                          </HStack>
                          <Box
                            color="gray.400"
                            transform={advancedOpen ? 'rotate(180deg)' : undefined}
                            transition="transform 0.15s ease"
                          >
                            <LuChevronDown size={15} />
                          </Box>
                        </Flex>

                        <Collapsible.Root open={advancedOpen || !datesState.isValid}>
                          <Collapsible.Content>
                            <Stack gap={4} p={3} bg="blackAlpha.200">
                              <Field.Root>
                                <Field.Label fontSize="xs" color="gray.200">
                                  {t('Lists.contexts-title')}
                                </Field.Label>
                                <Input
                                  size="sm"
                                  variant="subtle"
                                  placeholder={t('Lists.contexts-title-placeholder')}
                                  maxLength={MAX_LIST_CONTEXT_TITLE_LENGTH}
                                  value={form.title}
                                  onChange={(e) =>
                                    setForm((prev) => ({ ...prev, title: e.target.value }))
                                  }
                                />
                                <Field.HelperText fontSize="xs">
                                  {t('Lists.contexts-title-help')}
                                </Field.HelperText>
                              </Field.Root>

                              {/* items only use their own dates when the list has a series type */}
                              {list.seriesType && (
                                <ListContextSeriesDatesFields
                                  form={datesForm}
                                  onChange={setDatesForm}
                                  state={datesState}
                                  rows={formRows}
                                  items={items}
                                  hasUnsavedChanges={hasUnsavedChanges}
                                />
                              )}
                            </Stack>
                          </Collapsible.Content>
                        </Collapsible.Root>
                      </Box>
                    </Stack>
                  </Tabs.Content>

                  <Tabs.Content
                    value="items"
                    p={4}
                    display="flex"
                    flexDirection="column"
                    flex="1"
                    minH={0}
                    _closed={{ display: 'none' }}
                  >
                    <LabelVisualItemPicker
                      listItems={listItems}
                      selectedIds={form.itemIids}
                      accentColor={form.color}
                      otherLabelsByItem={otherLabelsByItem}
                      onChange={(itemIids) => setForm((prev) => ({ ...prev, itemIids }))}
                    />
                  </Tabs.Content>
                </Tabs.Root>
              </Flex>
            </Dialog.Body>

            <Dialog.Footer borderTopWidth="1px" borderColor="whiteAlpha.100" py={3}>
              <Flex w="100%" justifyContent="space-between" alignItems="center" gap={2}>
                <Button size="sm" variant="ghost" onClick={onClose}>
                  {t('General.close')}
                </Button>
                <HStack gap={2}>
                  {activeTab === 'details' && (
                    <Button size="sm" variant="subtle" onClick={() => setActiveTab('items')}>
                      {t('Lists.contexts-items-choose', { count: form.itemIids.length })}
                    </Button>
                  )}
                  <Button
                    colorPalette="pink"
                    size="sm"
                    disabled={!canSave}
                    loading={saving}
                    onClick={save}
                  >
                    {form.id ? <LuSave /> : <LuPlus />}{' '}
                    {form.id ? t('Lists.contexts-save') : t('Lists.contexts-create')}
                  </Button>
                </HStack>
              </Flex>
            </Dialog.Footer>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** A sidebar row for one label; dragged by its handle so clicking the row selects it cleanly. */
function SortableSidebarRow({
  context,
  selected,
  dragLabel,
  dragDisabled,
  disabled,
  onSelect,
}: {
  context: ListContext;
  selected: boolean;
  dragLabel: string;
  dragDisabled: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: context.internal_id });

  return (
    <Flex
      ref={setNodeRef}
      alignItems="center"
      gap={1.5}
      px={1.5}
      py={1.5}
      borderRadius="md"
      bg={selected ? 'whiteAlpha.200' : 'transparent'}
      _hover={{ bg: selected ? 'whiteAlpha.200' : 'whiteAlpha.100' }}
      position="relative"
      zIndex={isDragging ? 2 : undefined}
      boxShadow={isDragging ? 'lg' : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <IconButton
        ref={setActivatorNodeRef}
        aria-label={dragLabel}
        size="2xs"
        variant="ghost"
        color="gray.500"
        cursor={dragDisabled ? 'default' : isDragging ? 'grabbing' : 'grab'}
        disabled={dragDisabled}
        touchAction="none"
        {...attributes}
        {...listeners}
      >
        <LuGripVertical size={13} />
      </IconButton>

      <Flex
        as="button"
        flex="1"
        minW={0}
        alignItems="center"
        gap={2}
        textAlign="left"
        cursor={disabled ? 'default' : 'pointer'}
        opacity={disabled ? 0.6 : 1}
        onClick={() => !disabled && onSelect()}
      >
        <Box
          w="10px"
          h="10px"
          borderRadius="full"
          flexShrink={0}
          style={{ background: context.color }}
        />
        <Text fontSize="xs" fontWeight={selected ? 'semibold' : 'normal'} truncate flex="1">
          {context.badgeText}
        </Text>
        <Badge size="xs" variant="subtle" colorPalette="gray" borderRadius="full">
          {context.itemIids.length}
        </Badge>
      </Flex>
    </Flex>
  );
}
