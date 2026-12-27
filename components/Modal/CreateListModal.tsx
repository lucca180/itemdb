import {
  Badge,
  Box,
  Button,
  Center,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Link,
  Portal,
  Spinner,
  Tabs,
  Text,
} from '@chakra-ui/react';
import axios from 'axios';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LuFileText, LuPalette, LuShield, LuSlidersHorizontal, LuTrash2 } from 'react-icons/lu';
import type { UserList } from '@types';
import { useAuth } from '@utils/auth';
import { useLists } from '@utils/useLists';
import MainLink from '@components/Utils/MainLink';
import { isListColorValid } from '@utils/list/listContexts';
import { canDeleteList, canEditListInfo } from '@utils/list/listPermissions';
import { isSeriesDateInputValid } from '@utils/list/seriesDates';
import DeleteListModal from '@components/Modal/DeleteListModal';
import {
  ListAppearanceTab,
  ListGeneralTab,
  ListOfficialTab,
  ListOrganizationTab,
  isValidHttpUrl,
  type EditableList,
} from '@components/Modal/CreateListModalFields';
import { useRouter } from '@i18n/navigation';
import { useToast } from '@utils/theme/toast';

export type CreateListModalProps = {
  list?: UserList;
  isOpen: boolean;
  onClose: () => void;
  refresh?: () => void;
  /** Opened from the list's own page: deleting it redirects to the owner's profile */
  isListPage?: boolean;
};

const defaultList: Partial<UserList> = {
  name: '',
  description: '',
  coverURL: '',
  colorHex: '',
  visibility: 'public',
  purpose: 'none',
  official: false,
};

// Cover palette is read in the browser, so only hosts that send CORS headers work;
// anything else resolves to null and the server falls back to its allowlisted palette.
const loadCoverSwatches = async (url: string) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();

  const { getSwatches } = await import('colorthief');
  return getSwatches(img);
};

const getCoverSwatches = (url: string) =>
  loadCoverSwatches(url).catch((err) => {
    console.error(err);
    return null;
  });

const CreateListModal = ({
  list: initialList,
  isOpen,
  onClose,
  refresh,
  isListPage,
}: CreateListModalProps) => {
  const t = useTranslations();
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const router = useRouter();
  const toast = useToast();

  const handleDeleted = () => {
    if (!initialList) return;

    setDeleteOpen(false);
    onClose();

    if (isListPage) {
      router.push(`/lists/${initialList.owner.username}`);
      return;
    }

    toast({
      id: 'list-deleted',
      status: 'success',
      title: t('Lists.list-deleted', { name: initialList.name }),
    });
    refresh?.();
  };

  return (
    <>
      {isOpen && (
        <CreateListModalDialog
          key={initialList?.internal_id ?? 'new'}
          initialList={initialList}
          onClose={onClose}
          refresh={refresh}
          onRequestDelete={() => setDeleteOpen(true)}
        />
      )}

      {isDeleteOpen && initialList && (
        <DeleteListModal
          isOpen={isDeleteOpen}
          onClose={() => setDeleteOpen(false)}
          selectedLists={[initialList.internal_id]}
          username={initialList.owner.username ?? ''}
          listName={initialList.name}
          refresh={handleDeleted}
        />
      )}
    </>
  );
};

/**
 * Mounted only while `isOpen` is true so form state (`list`, `tab`, `coverPalette`, `error`)
 * always starts fresh even when a caller keeps `<CreateListModal isOpen={open} />` mounted.
 */
const CreateListModalDialog = ({
  initialList,
  onClose,
  refresh,
  onRequestDelete,
}: {
  initialList?: UserList;
  onClose: () => void;
  refresh?: () => void;
  onRequestDelete: () => void;
}) => {
  const t = useTranslations();
  const { user } = useAuth();
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [list, setList] = useState<EditableList>(initialList ?? defaultList);
  const [tab, setTab] = useState('general');
  const [coverPalette, setCoverPalette] = useState<string[]>([]);
  const [loadingPalette, setLoadingPalette] = useState(false);
  // bumped when the cover changes, so a palette still loading for the old one is dropped
  const paletteRequestRef = useRef(0);
  const { revalidate } = useLists();

  // official lists: curators see a notice instead of the form (only admins edit the list info)
  const isLocked =
    !!initialList &&
    !canEditListInfo({ official: initialList.official, ownerId: initialList.owner.id }, user);
  const canDelete =
    !!initialList &&
    canDeleteList({ official: initialList.official, ownerId: initialList.owner.id }, user);

  useEffect(() => {
    if (!user?.isAdmin || !initialList?.internal_id) return;

    const username = initialList.owner?.username ?? user.username;
    if (!username) return;

    axios
      .get(`/api/v1/lists/${username}/${initialList.internal_id}`)
      .then((res) => {
        if (!res.data) return;
        setList((prev) => ({
          ...prev,
          seoTitle: res.data.seoTitle ?? '',
          seoDescription: res.data.seoDescription ?? '',
        }));
      })
      .catch(() => undefined);
  }, [user?.isAdmin, user?.username, initialList?.internal_id, initialList?.owner?.username]);

  const nameInvalid = /^\d+$/.test((list.name ?? '').trim());
  const colorInvalid = !isListColorValid(list.colorHex);
  // the date inputs only show on edit for this series type
  const hasInvalidDates =
    !!initialList &&
    list.seriesType === 'listDates' &&
    (!isSeriesDateInputValid(list.seriesStart) || !isSeriesDateInputValid(list.seriesEnd));
  const missingCategory = !!user?.isAdmin && !!list.official && !list.officialCategory;
  const officialInvalid = hasInvalidDates || missingCategory;
  const canSave = !!(list.name ?? '').trim() && !nameInvalid && !colorInvalid && !officialInvalid;

  const saveChanges = async () => {
    if (!user || isLocked) return;
    setLoading(true);
    setError(false);

    let colorHex = list.colorHex?.trim();
    if ((!colorHex || colorHex === '#000000') && isValidHttpUrl(list.coverURL)) {
      const swatches = await getCoverSwatches(list.coverURL!);
      colorHex = swatches?.Vibrant?.color.hex() ?? colorHex;
    }

    const data = {
      list_id: list.internal_id,
      name: list.name,
      description: list.description,
      coverURL: list.coverURL,
      visibility: list.visibility,
      purpose: list.purpose,
      colorHex,
      official: user.isAdmin ? list.official : undefined,
      officialCategory: user.isAdmin ? list.officialCategory : undefined,
      officialTag: user.isAdmin ? list.officialTag?.join(',') : undefined,
      sortInfo: {
        sortBy: list.sortBy,
        sortDir: list.sortDir,
      },
      seriesType: list.seriesType,
      seriesStart: list.seriesStart,
      seriesEnd: list.seriesEnd,
      listUserTag: list.userTag ?? '',
      canBeLinked: String(list.canBeLinked ?? true) === 'true',
      groupByContext:
        initialList && initialList.dynamicType !== 'search'
          ? String(list.groupByContext) === 'true'
          : undefined,
      highlight: list.highlight,
      highlightText: list.highlightText,
      ...(user.isAdmin
        ? {
            seoTitle: list.seoTitle ?? '',
            seoDescription: list.seoDescription ?? '',
          }
        : {}),
    };

    const username = list.owner?.username ?? user.username;
    const request = initialList
      ? axios.post(`/api/v1/lists/${username}/${list.internal_id}`, data)
      : axios.post(`/api/v1/lists/${username}`, data);

    // Keep only the awaited request inside try/catch so React Compiler can optimize the component.
    let res: { data?: { success?: boolean } } | undefined;
    try {
      res = await request;
    } catch (err) {
      console.error(err);
    }

    setLoading(false);

    if (!res?.data?.success) {
      setError(true);
      return;
    }

    refresh?.();
    revalidate();
    onClose();
  };

  const loadColorPalette = async () => {
    const url = list.coverURL;
    if (!url || !isValidHttpUrl(url)) {
      setCoverPalette([]);
      return;
    }

    paletteRequestRef.current += 1;
    const request = paletteRequestRef.current;

    setLoadingPalette(true);
    const swatches = await getCoverSwatches(url);
    if (request !== paletteRequestRef.current) return;

    const colors = [
      ...new Set(
        Object.values(swatches ?? {}).flatMap((swatch) => (swatch ? [swatch.color.hex()] : []))
      ),
    ];
    setCoverPalette(colors);
    setLoadingPalette(false);
  };

  const clearColorPalette = () => {
    paletteRequestRef.current += 1;
    setCoverPalette([]);
    setLoadingPalette(false);
  };

  return (
    <Dialog.Root
      open
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      placement="center"
      size={{ base: 'full', md: 'lg' }}
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW={{ md: '620px' }} minH={{ md: 'auto' }} borderRadius={{ md: 'l3' }}>
            <Dialog.Header pb={2}>
              <HStack gap={2} pr={8}>
                <Dialog.Title>
                  {initialList ? t('Button.edit') : t('General.create')} {t('Lists.List')}
                </Dialog.Title>
                {initialList && (
                  <Badge size="xs" variant="subtle" colorPalette="gray">
                    #{initialList.internal_id}
                  </Badge>
                )}
              </HStack>
            </Dialog.Header>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body p={0} display="flex" flexDirection="column" minH={0}>
              {isLocked && (
                <Box p={5}>
                  <Text fontSize="sm" textAlign="center">
                    {t.rich('Lists.official-curator-locked', {
                      Feedback: (chunk) => (
                        <Link asChild color="green.200" fontWeight="bold">
                          <MainLink href="/feedback" trackEvent="official-curator-feedback">
                            {chunk}
                          </MainLink>
                        </Link>
                      ),
                    })}
                  </Text>
                </Box>
              )}

              {!isLoading && !isLocked && (
                <>
                  {initialList && user?.id !== initialList.owner.id && user?.isAdmin && (
                    <Box px={5} pb={2}>
                      <Text fontSize="xs" textAlign="center" color="red.300">
                        {t('Lists.admin-edit-msg')}
                      </Text>
                    </Box>
                  )}

                  <Tabs.Root
                    value={tab}
                    onValueChange={(e) => setTab(e.value)}
                    variant="line"
                    size="sm"
                    lazyMount
                    display="flex"
                    flexDirection="column"
                    flex="1"
                    minH={0}
                  >
                    <Tabs.List px={5} borderColor="whiteAlpha.150">
                      <Tabs.Trigger value="general">
                        <LuFileText size={13} /> {t('Lists.edit-modal-tab-general')}
                        {nameInvalid && (
                          <Box w="6px" h="6px" borderRadius="full" bg="red.400" ml={0.5} />
                        )}
                      </Tabs.Trigger>
                      <Tabs.Trigger value="appearance">
                        <LuPalette size={13} /> {t('Lists.edit-modal-tab-appearance')}
                        {colorInvalid && (
                          <Box w="6px" h="6px" borderRadius="full" bg="red.400" ml={0.5} />
                        )}
                      </Tabs.Trigger>
                      <Tabs.Trigger value="organization">
                        <LuSlidersHorizontal size={13} /> {t('Lists.edit-modal-tab-organization')}
                      </Tabs.Trigger>
                      {user?.isAdmin && (
                        <Tabs.Trigger value="official">
                          <LuShield size={13} /> {t('Lists.edit-modal-tab-official')}
                          {(list.official || officialInvalid) && (
                            <Box
                              w="6px"
                              h="6px"
                              borderRadius="full"
                              bg={officialInvalid ? 'red.400' : 'blue.400'}
                              ml={0.5}
                            />
                          )}
                        </Tabs.Trigger>
                      )}
                    </Tabs.List>

                    <Box overflowY="auto" p={5} flex="1" minH={0}>
                      <Tabs.Content value="general" p={0} _closed={{ display: 'none' }}>
                        <ListGeneralTab list={list} nameInvalid={nameInvalid} onChange={setList} />
                      </Tabs.Content>

                      <Tabs.Content value="appearance" p={0} _closed={{ display: 'none' }}>
                        <ListAppearanceTab
                          list={list}
                          colorInvalid={colorInvalid}
                          coverPalette={coverPalette}
                          loadingPalette={loadingPalette}
                          onLoadCoverPalette={loadColorPalette}
                          onClearCoverPalette={clearColorPalette}
                          onChange={setList}
                        />
                      </Tabs.Content>

                      <Tabs.Content value="organization" p={0} _closed={{ display: 'none' }}>
                        <ListOrganizationTab
                          list={list}
                          showGroupByLabel={!!initialList && initialList.dynamicType !== 'search'}
                          onChange={setList}
                        />
                      </Tabs.Content>

                      {user?.isAdmin && (
                        <Tabs.Content value="official" p={0} _closed={{ display: 'none' }}>
                          <ListOfficialTab
                            list={list}
                            isEditing={!!initialList}
                            onChange={setList}
                          />
                        </Tabs.Content>
                      )}
                    </Box>
                  </Tabs.Root>
                </>
              )}

              {isLoading && (
                <Center py={10}>
                  <Spinner />
                </Center>
              )}
              {/* the form stays on screen so nothing typed is lost */}
              {error && (
                <Text role="alert" fontSize="sm" textAlign="center" color="red.400" px={5} pb={3}>
                  {t('General.an-error-occured-please-try-again-later')}
                </Text>
              )}
            </Dialog.Body>

            <Dialog.Footer borderTopWidth="1px" borderColor="whiteAlpha.100" py={3}>
              {isLocked && (
                <Button size="sm" variant="ghost" onClick={onClose}>
                  {t('General.close')}
                </Button>
              )}
              {!isLoading && !isLocked && (
                <Flex w="100%" justifyContent="space-between" alignItems="center" gap={2}>
                  {canDelete ? (
                    <Button size="sm" variant="ghost" colorPalette="red" onClick={onRequestDelete}>
                      <LuTrash2 /> {t('General.delete')}
                    </Button>
                  ) : (
                    <Box />
                  )}

                  <HStack gap={2}>
                    <Button size="sm" variant="ghost" onClick={onClose}>
                      {t('General.cancel')}
                    </Button>
                    <Button size="sm" disabled={!canSave} onClick={saveChanges}>
                      {initialList ? t('General.save') : t('General.create')}
                    </Button>
                  </HStack>
                </Flex>
              )}
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};

export default CreateListModal;
