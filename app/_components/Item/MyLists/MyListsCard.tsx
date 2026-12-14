'use client';

import {
  Badge,
  Box,
  Flex,
  Icon,
  IconButton,
  Image as ChakraImg,
  Link,
  Menu,
  Portal,
  Text,
  useDisclosure,
} from '@chakra-ui/react';
import { useToast } from '@utils/theme/toast';
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from '@i18n/navigation';
import CardBase from '@components/Card/CardBase';
import MainLink from '@components/Utils/MainLink';
import Tooltip from '@components/Utils/Tooltip';
import Image from 'next/image';
import DynamicIcon from '@assets/icons/dynamic.png';
import { isChecklist } from '@utils/list/dynamicListLabels';
import dynamic from 'next/dynamic';
import axios from 'axios';
import Color from 'color';
import {
  LuArrowLeftRight,
  LuCheck,
  LuCircle,
  LuEllipsisVertical,
  LuEye,
  LuEyeOff,
  LuGlobeLock,
  LuHeart,
  LuLock,
  LuMinus,
  LuPlus,
  LuStar,
  LuTrash2,
} from 'react-icons/lu';
import { isDynamicActionDisabled } from '@utils/utils';
import type { ItemActionModalProps } from '@components/Modal/ItemActionModal';
import type { ItemData, ListItemInfo, ObligatoryUserList } from '@types';

const Markdown = dynamic(() => import('@components/Utils/Markdown'));

const ItemActionModal = dynamic<ItemActionModalProps>(
  () => import('@components/Modal/ItemActionModal'),
  { ssr: false }
);
const DuplicatedItemModal = dynamic(() => import('@components/Modal/DuplicatedItemModal'), {
  ssr: false,
});

export type MyListsCardLabels = {
  title: string;
  changesSaved: string;
  somethingWentWrong: string;
  tryAgainLater: string;
  saving: string;
  hidden: string;
  /** Checklists call hidden items "collected" */
  collected: string;
  pending: string;
  highlight: string;
  markAsHidden: string;
  unmarkAsHidden: string;
  markAsCollected: string;
  unmarkAsCollected: string;
  markAsHighlight: string;
  unmarkAsHighlight: string;
  changeQuantity: string;
  deleteFromList: string;
  seeking: string;
  trading: string;
  private: string;
  unlisted: string;
  dynamicList: string;
  checklist: string;
};

type Props = {
  item: ItemData;
  labels: MyListsCardLabels;
  lists: ObligatoryUserList[];
};

const AMOUNT_DEBOUNCE_MS = 450;

function getListAccentColor(hex: string | null | undefined, fallback: string): string {
  if (!hex || hex.toLowerCase() === '#fff' || hex.toLowerCase() === '#ffffff') {
    return fallback;
  }
  return hex;
}

function getFirstDescriptionLine(description: string | null | undefined): string | null {
  if (!description) return null;
  const line = description.split(/[\r\n]+/)[0]?.trim();
  return line || null;
}

function ListCoverThumb({
  name,
  coverURL,
  accentHex,
}: {
  name: string;
  coverURL: string | null;
  accentHex: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const rgb = Color(accentHex).rgb().round().array();
  const showImage = !!coverURL && !imgFailed;

  return (
    <Flex
      w="36px"
      h="36px"
      flexShrink={0}
      borderRadius="md"
      alignItems="center"
      justifyContent="center"
      overflow="hidden"
      bg={`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.25)`}
      border="1px solid"
      borderColor={`rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.45)`}
    >
      {showImage ? (
        <ChakraImg
          src={coverURL}
          alt={name}
          w="100%"
          h="100%"
          objectFit="cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <Text fontSize="xs" fontWeight="bold" color="whiteAlpha.900" userSelect="none">
          {name.slice(0, 2).toUpperCase()}
        </Text>
      )}
    </Flex>
  );
}

export function MyListsCard({ item, labels, lists: serverLists }: Props) {
  const router = useRouter();
  const { open: isOpen, onOpen, onClose } = useDisclosure();
  const { open: isActionOpen, onOpen: onActionOpen, onClose: onActionClose } = useDisclosure();

  const [lists, setLists] = useState(serverLists);
  const [prevServerLists, setPrevServerLists] = useState(serverLists);
  const [selectedList, setSelectedList] = useState<ObligatoryUserList | undefined>();
  const amountTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const amountBackupRef = useRef<Map<number, number>>(new Map());

  if (serverLists !== prevServerLists) {
    setPrevServerLists(serverLists);
    setLists(serverLists);
  }

  useEffect(() => {
    const timers = amountTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const linkColor = Color(item.color.hex).lightness(70).hex();
  const toast = useToast();

  const refreshLists = () => router.refresh();

  const persistItemInfo = (
    list: ObligatoryUserList,
    nextItemInfo: ListItemInfo,
    onSuccess?: () => void,
    onError?: () => void
  ) => {
    const promise = axios
      .post(`/api/v1/lists/${list.owner.username}/${list.internal_id}`, {
        list_id: list.internal_id,
        itemInfo: [nextItemInfo],
      })
      .then(() => {
        onSuccess?.();
      })
      .catch((err) => {
        onError?.();
        throw err;
      });

    toast.promise(promise, {
      success: { id: 'my-lists-action-success', title: labels.changesSaved },
      error: {
        id: 'my-lists-action-error',
        title: labels.somethingWentWrong,
        description: labels.tryAgainLater,
      },
      loading: { id: 'my-lists-action-loading', title: `${labels.saving}...` },
    });
  };

  const doAction = (list: ObligatoryUserList, action: 'hide' | 'highlight') => {
    const itemInfo = list.itemInfo[0];
    const nextItemInfo: ListItemInfo = {
      ...itemInfo,
      isHidden: action === 'hide' ? !itemInfo.isHidden : itemInfo.isHidden,
      isHighlight: action === 'highlight' ? !itemInfo.isHighlight : itemInfo.isHighlight,
    };

    persistItemInfo(list, nextItemInfo, () => {
      setLists((prev) =>
        prev.map((entry) =>
          entry.internal_id === list.internal_id ? { ...entry, itemInfo: [nextItemInfo] } : entry
        )
      );
    });
  };

  const handleStepAmount = (list: ObligatoryUserList, delta: number) => {
    const current = list.itemInfo[0];
    const nextAmount = Math.max(1, Math.min(999, current.amount + delta));
    if (nextAmount === current.amount) return;

    if (!amountBackupRef.current.has(list.internal_id)) {
      amountBackupRef.current.set(list.internal_id, current.amount);
    }

    const nextItemInfo: ListItemInfo = { ...current, amount: nextAmount };

    setLists((prev) =>
      prev.map((entry) =>
        entry.internal_id === list.internal_id ? { ...entry, itemInfo: [nextItemInfo] } : entry
      )
    );

    const existingTimer = amountTimersRef.current.get(list.internal_id);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      amountTimersRef.current.delete(list.internal_id);
      const fallbackAmount = amountBackupRef.current.get(list.internal_id);

      persistItemInfo(
        list,
        nextItemInfo,
        () => {
          amountBackupRef.current.delete(list.internal_id);
        },
        () => {
          amountBackupRef.current.delete(list.internal_id);
          if (fallbackAmount !== undefined) {
            setLists((prev) =>
              prev.map((entry) =>
                entry.internal_id === list.internal_id
                  ? { ...entry, itemInfo: [{ ...entry.itemInfo[0], amount: fallbackAmount }] }
                  : entry
              )
            );
          }
        }
      );
    }, AMOUNT_DEBOUNCE_MS);

    amountTimersRef.current.set(list.internal_id, timer);
  };

  const handleOpen = (list: ObligatoryUserList) => {
    setSelectedList(list);
    onOpen();
  };

  const handleActionOpen = (list: ObligatoryUserList) => {
    setSelectedList(list);
    onActionOpen();
  };

  if (!lists.length) return null;

  const cardTitle = (
    <Flex alignItems="center" justifyContent="center" gap={2}>
      <Text as="span">{labels.title}</Text>
      <Box
        as="span"
        fontSize="xs"
        fontWeight="semibold"
        px={1.5}
        py="1px"
        borderRadius="full"
        bg="blackAlpha.400"
        color="whiteAlpha.900"
        lineHeight="1.3"
      >
        {lists.length}
      </Box>
    </Flex>
  );

  return (
    <>
      {isOpen && selectedList && (
        <DuplicatedItemModal
          isOpen={isOpen}
          onClose={onClose}
          item={item}
          list={selectedList}
          onChange={refreshLists}
          itemInfo={selectedList.itemInfo[0]}
        />
      )}

      {isActionOpen && selectedList && (
        <ItemActionModal
          refresh={refreshLists}
          isOpen={isActionOpen}
          onClose={onActionClose}
          selectedItems={[selectedList.itemInfo[0]]}
          action={'delete'}
          list={selectedList}
        />
      )}

      <CardBase title={cardTitle} color={item.color.rgb}>
        <Flex flexFlow="column" gap={2}>
          {lists.map((list) => {
            const info = list.itemInfo[0];
            const checklist = isChecklist(list);
            const isCollected = checklist && info.isHidden;
            const isHiddenRegular = !checklist && info.isHidden;
            const accent = getListAccentColor(list.colorHex, item.color.hex);
            const desc = getFirstDescriptionLine(list.description);
            const removeDisabled = isDynamicActionDisabled('remove', list.dynamicType);

            return (
              <Flex
                key={list.internal_id}
                position="relative"
                alignItems={{ base: 'flex-start', sm: 'center' }}
                flexFlow={{ base: 'column', sm: 'row' }}
                gap={3}
                px={3}
                py={2.5}
                borderRadius="md"
                bg={isCollected ? 'rgba(47, 133, 90, 0.16)' : 'blackAlpha.400'}
                border="1px solid"
                borderColor={
                  isCollected
                    ? 'green.500/40'
                    : info.isHighlight
                      ? 'orange.400/35'
                      : 'whiteAlpha.100'
                }
                overflow="hidden"
                transition="background 0.15s, border-color 0.15s"
                _hover={{
                  bg: isCollected ? 'rgba(47, 133, 90, 0.22)' : 'blackAlpha.500',
                  borderColor: isCollected ? 'green.400/50' : 'whiteAlpha.200',
                }}
              >
                {/* Left color accent rail */}
                <Box
                  position="absolute"
                  left={0}
                  top={0}
                  bottom={0}
                  w="3px"
                  bg={isCollected ? 'green.400' : accent}
                  opacity={isHiddenRegular ? 0.65 : 1}
                />

                {/* Identity: Cover + Title + Metadata + Optional 1-line Description */}
                <Flex alignItems="center" gap={2.5} flex={1} minW={0} w="100%">
                  <Box opacity={isHiddenRegular ? 0.68 : 1}>
                    <ListCoverThumb name={list.name} coverURL={list.coverURL} accentHex={accent} />
                  </Box>

                  <Flex flexFlow="column" minW={0} flex={1} gap={0.5}>
                    <Flex alignItems="center" gap={1.5} flexWrap="wrap" minW={0}>
                      <Flex
                        alignItems="center"
                        gap={1.5}
                        minW={0}
                        maxW="100%"
                        opacity={isHiddenRegular ? 0.72 : 1}
                      >
                        <Link
                          asChild
                          fontWeight="bold"
                          fontSize="sm"
                          color={isCollected ? 'green.200' : 'white'}
                          lineClamp={1}
                          minW={0}
                        >
                          <MainLink
                            href={`/lists/${list.owner.username}/${list.slug ?? list.internal_id}`}
                          >
                            {list.name}
                          </MainLink>
                        </Link>

                        {list.dynamicType && (
                          <Tooltip label={checklist ? labels.checklist : labels.dynamicList}>
                            <Flex
                              as="span"
                              display="inline-flex"
                              alignItems="center"
                              justifyContent="center"
                              px={1}
                              h="16px"
                              borderRadius="sm"
                              bg="orange.400/20"
                              flexShrink={0}
                            >
                              <Image
                                src={DynamicIcon}
                                alt={checklist ? labels.checklist : labels.dynamicList}
                                width={7}
                                style={{ display: 'block' }}
                              />
                            </Flex>
                          </Tooltip>
                        )}
                      </Flex>

                      {list.purpose !== 'none' && (
                        <Flex
                          as="span"
                          display="inline-flex"
                          alignItems="center"
                          gap={1}
                          px={1.5}
                          py="1px"
                          borderRadius="sm"
                          fontSize="2xs"
                          fontWeight="semibold"
                          textTransform="uppercase"
                          letterSpacing="0.02em"
                          bg={list.purpose === 'seeking' ? 'pink.500/20' : 'teal.500/20'}
                          color={list.purpose === 'seeking' ? 'pink.200' : 'teal.200'}
                        >
                          <Icon
                            as={list.purpose === 'seeking' ? LuHeart : LuArrowLeftRight}
                            boxSize="10px"
                          />
                          {list.purpose === 'seeking' ? labels.seeking : labels.trading}
                        </Flex>
                      )}

                      {list.visibility !== 'public' && (
                        <Tooltip
                          label={list.visibility === 'private' ? labels.private : labels.unlisted}
                        >
                          <Flex
                            as="span"
                            display="inline-flex"
                            alignItems="center"
                            color="whiteAlpha.600"
                            _hover={{ color: 'whiteAlpha.900' }}
                          >
                            <Icon
                              as={list.visibility === 'private' ? LuLock : LuGlobeLock}
                              boxSize="12px"
                            />
                          </Flex>
                        </Tooltip>
                      )}

                      {item.isNC && info.capValue != null && (
                        <Badge
                          size="xs"
                          colorPalette="purple"
                          variant="subtle"
                          textTransform="none"
                        >
                          {info.capValue} cap
                        </Badge>
                      )}

                      {isHiddenRegular && (
                        <Badge
                          size="xs"
                          bg="whiteAlpha.200"
                          color="whiteAlpha.900"
                          variant="subtle"
                        >
                          <Icon as={LuEyeOff} boxSize="10px" mr={1} />
                          {labels.hidden}
                        </Badge>
                      )}
                    </Flex>

                    {desc && (
                      <Text
                        fontSize="xs"
                        color={isHiddenRegular ? 'whiteAlpha.500' : 'whiteAlpha.700'}
                        lineClamp={1}
                        as="div"
                        css={{
                          '& p': { display: 'inline' },
                          '& a': { color: linkColor },
                        }}
                      >
                        <Markdown>{desc}</Markdown>
                      </Text>
                    )}
                  </Flex>
                </Flex>

                {/* Right Direct Actions */}
                <Flex
                  alignItems="center"
                  gap={1.5}
                  flexShrink={0}
                  w={{ base: '100%', sm: 'auto' }}
                  justifyContent="flex-end"
                >
                  {checklist ? (
                    <Tooltip
                      label={isCollected ? labels.unmarkAsCollected : labels.markAsCollected}
                    >
                      <Flex alignItems="center" gap={1.5}>
                        <IconButton
                          aria-label={
                            isCollected ? labels.unmarkAsCollected : labels.markAsCollected
                          }
                          size="2xs"
                          borderRadius="full"
                          variant={isCollected ? 'solid' : 'outline'}
                          colorPalette={isCollected ? 'green' : 'whiteAlpha'}
                          borderColor={isCollected ? undefined : 'whiteAlpha.400'}
                          onClick={() => doAction(list, 'hide')}
                        >
                          <Icon as={isCollected ? LuCheck : LuCircle} boxSize="12px" />
                        </IconButton>
                        <Badge
                          size="xs"
                          colorPalette={isCollected ? 'green' : 'whiteAlpha'}
                          variant={isCollected ? 'subtle' : 'outline'}
                          color={isCollected ? undefined : 'whiteAlpha.800'}
                          boxShadow={
                            isCollected ? undefined : 'inset 0 0 0 1px rgba(255,255,255,0.28)'
                          }
                          cursor="pointer"
                          onClick={() => doAction(list, 'hide')}
                        >
                          {isCollected ? labels.collected : labels.pending}
                        </Badge>
                      </Flex>
                    </Tooltip>
                  ) : (
                    <Flex
                      alignItems="center"
                      bg="blackAlpha.400"
                      border="1px solid"
                      borderColor="whiteAlpha.200"
                      borderRadius="md"
                      h="28px"
                      overflow="hidden"
                      flexShrink={0}
                    >
                      <IconButton
                        aria-label={labels.changeQuantity}
                        size="2xs"
                        variant="ghost"
                        h="100%"
                        minW="24px"
                        borderRadius="none"
                        color="whiteAlpha.700"
                        _hover={{ bg: 'whiteAlpha.100', color: 'white' }}
                        disabled={info.amount <= 1}
                        onClick={() => handleStepAmount(list, -1)}
                      >
                        <LuMinus size={11} />
                      </IconButton>
                      <Text
                        fontSize="xs"
                        fontWeight="bold"
                        px={2}
                        minW="28px"
                        textAlign="center"
                        fontVariantNumeric="tabular-nums"
                        color={info.amount > 1 ? 'white' : 'whiteAlpha.800'}
                        userSelect="none"
                      >
                        {info.amount}×
                      </Text>
                      <IconButton
                        aria-label={labels.changeQuantity}
                        size="2xs"
                        variant="ghost"
                        h="100%"
                        minW="24px"
                        borderRadius="none"
                        color="whiteAlpha.700"
                        _hover={{ bg: 'whiteAlpha.100', color: 'white' }}
                        disabled={info.amount >= 999}
                        onClick={() => handleStepAmount(list, 1)}
                      >
                        <LuPlus size={11} />
                      </IconButton>
                    </Flex>
                  )}

                  <Tooltip
                    label={info.isHighlight ? labels.unmarkAsHighlight : labels.markAsHighlight}
                  >
                    <IconButton
                      aria-label={
                        info.isHighlight ? labels.unmarkAsHighlight : labels.markAsHighlight
                      }
                      size="xs"
                      variant={info.isHighlight ? 'subtle' : 'ghost'}
                      colorPalette={info.isHighlight ? 'orange' : 'whiteAlpha'}
                      color={info.isHighlight ? 'orange.300' : 'whiteAlpha.500'}
                      _hover={{
                        color: info.isHighlight ? 'orange.200' : 'orange.300',
                        bg: 'whiteAlpha.100',
                      }}
                      onClick={() => doAction(list, 'highlight')}
                    >
                      <LuStar fill={info.isHighlight ? 'currentColor' : 'none'} />
                    </IconButton>
                  </Tooltip>

                  <Menu.Root>
                    <Menu.Trigger asChild>
                      <IconButton
                        aria-label="Options"
                        size="xs"
                        variant="ghost"
                        color="whiteAlpha.700"
                        _hover={{ color: 'white', bg: 'whiteAlpha.200' }}
                      >
                        <LuEllipsisVertical />
                      </IconButton>
                    </Menu.Trigger>
                    <Portal>
                      <Menu.Positioner>
                        <Menu.Content>
                          <Menu.Item
                            value="hide"
                            fontSize="sm"
                            cursor="pointer"
                            _hover={{ bg: 'whiteAlpha.100' }}
                            _highlighted={{ bg: 'whiteAlpha.100' }}
                            onClick={() => doAction(list, 'hide')}
                          >
                            <Icon
                              as={checklist ? LuCheck : info.isHidden ? LuEye : LuEyeOff}
                              boxSize="14px"
                            />
                            {checklist
                              ? info.isHidden
                                ? labels.unmarkAsCollected
                                : labels.markAsCollected
                              : info.isHidden
                                ? labels.unmarkAsHidden
                                : labels.markAsHidden}
                          </Menu.Item>
                          <Menu.Item
                            value="highlight"
                            fontSize="sm"
                            cursor="pointer"
                            _hover={{ bg: 'whiteAlpha.100' }}
                            _highlighted={{ bg: 'whiteAlpha.100' }}
                            onClick={() => doAction(list, 'highlight')}
                          >
                            <Icon as={LuStar} boxSize="14px" />
                            {info.isHighlight ? labels.unmarkAsHighlight : labels.markAsHighlight}
                          </Menu.Item>
                          <Menu.Item
                            value="quantity"
                            fontSize="sm"
                            cursor="pointer"
                            _hover={{ bg: 'whiteAlpha.100' }}
                            _highlighted={{ bg: 'whiteAlpha.100' }}
                            onClick={() => handleOpen(list)}
                          >
                            <Icon as={LuPlus} boxSize="14px" />
                            {labels.changeQuantity}
                          </Menu.Item>
                          <Menu.Item
                            value="delete"
                            fontSize="sm"
                            color="red.300"
                            disabled={removeDisabled}
                            cursor={removeDisabled ? 'not-allowed' : 'pointer'}
                            _hover={removeDisabled ? undefined : { bg: 'red.500/20' }}
                            _highlighted={removeDisabled ? undefined : { bg: 'red.500/20' }}
                            onClick={() => {
                              if (!removeDisabled) handleActionOpen(list);
                            }}
                          >
                            <Icon as={LuTrash2} boxSize="14px" />
                            {labels.deleteFromList}
                          </Menu.Item>
                        </Menu.Content>
                      </Menu.Positioner>
                    </Portal>
                  </Menu.Root>
                </Flex>
              </Flex>
            );
          })}
        </Flex>
      </CardBase>
    </>
  );
}
