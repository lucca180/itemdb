'use client';

import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Icon,
  IconButton,
  Image as ChakraImage,
  Link,
  Stack,
  Text,
  Tooltip,
} from '@chakra-ui/react';
import Color from 'color';
import dynamic from 'next/dynamic';
import NextImage from 'next/image';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FaShareAlt } from 'react-icons/fa';
import { LuChevronDown, LuChevronUp } from 'react-icons/lu';
import { ListBreadcrumb } from '@components/Breadcrumbs/ListBreadcrumb';
import Image from '@components/Utils/Image';
import MainLink from '@components/Utils/MainLink';
import type { UserList } from '@types';
import { useDynamicListLabels } from '@utils/list/dynamicListLabels';
import { getListLink } from '@utils/list/listLink';
import { useToast } from '@utils/theme/toast';
import DynamicIcon from '@assets/icons/dynamic.png';
import logoIcon from '@assets/logo_icon.svg';

const Markdown = dynamic(() => import('@components/Utils/Markdown'));

const FALLBACK_COLOR_HEX = '#4A5568';
const LONG_DESCRIPTION_THRESHOLD = 165;

type SpecialListSearchCardProps = {
  userList: UserList;
  onOpenHistory?: () => void;
  /** Keep a single `<h1>` in the DOM when rendered in both desktop and mobile slots. */
  headingAs?: 'h1' | 'h2';
};

function hexToRgba(hex: string, alpha: number): string {
  try {
    const [r, g, b] = Color(hex).rgb().round().array();
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  } catch {
    return `rgba(74, 85, 104, ${alpha})`;
  }
}

function getLinkAccent(hex: string): string {
  try {
    const c = Color(hex);
    return c.lightness() < 65 ? c.lightness(74).hex() : c.hex();
  } catch {
    return '#CBD5E0';
  }
}

export function SpecialListSearchCard({
  userList,
  onOpenHistory,
  headingAs = 'h1',
}: SpecialListSearchCardProps) {
  const t = useTranslations();
  const toast = useToast();
  const { getNoun } = useDynamicListLabels();
  const [expanded, setExpanded] = useState(false);

  const listColorHex = userList.colorHex || FALLBACK_COLOR_HEX;
  const linkColor = getLinkAccent(listColorHex);
  const isLongDescription = (userList.description?.length ?? 0) > LONG_DESCRIPTION_THRESHOLD;

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}${getListLink(userList)}`);
    toast({
      id: 'search-list-copy-link',
      title: t('General.link-copied'),
      status: 'success',
      duration: 3000,
      isClosable: true,
    });
  };

  return (
    <Box mb={4} borderRadius="md" overflow="hidden" bg="gray.600">
      {/* Tinted cover header band */}
      <Box
        px={3.5}
        pt={3.5}
        pb={3}
        bgColor="gray.700"
        bgGradient={`linear-gradient(180deg, ${hexToRgba(listColorHex, 0.42)} 0%, ${hexToRgba(listColorHex, 0.14)} 100%)`}
      >
        <Box fontSize="xs" opacity={0.8} mb={2.5}>
          <ListBreadcrumb list={userList} show={2} skipCurrent useAppDir />
        </Box>

        <HStack gap={3} alignItems="center">
          <Flex
            w="58px"
            h="58px"
            p={1.5}
            flex="0 0 auto"
            borderRadius="md"
            overflow="hidden"
            bg={hexToRgba(listColorHex, 0.5)}
            alignItems="center"
            justifyContent="center"
          >
            {!userList.coverURL && (
              <Image src={logoIcon} width={32} style={{ opacity: 0.85 }} alt="" />
            )}
            {userList.coverURL && userList.official && (
              <Image
                src={userList.coverURL}
                priority
                width={58}
                height={58}
                objectFit="cover"
                w="100%"
                h="100%"
                borderRadius="sm"
                quality={100}
                alt={userList.name}
              />
            )}
            {userList.coverURL && !userList.official && (
              <ChakraImage
                src={userList.coverURL}
                objectFit="cover"
                w="100%"
                h="100%"
                borderRadius="sm"
                alt={userList.name}
              />
            )}
          </Flex>

          <Stack gap={1.5} minW={0} flex="1">
            <HStack gap={1.5} flexWrap="wrap">
              {userList.official && (
                <Badge asChild size="xs" borderRadius="md" colorPalette="blue" variant="solid">
                  <MainLink href="/lists/official">✓ {t('General.official')}</MainLink>
                </Badge>
              )}
              {!!userList.dynamicType && (
                <Badge asChild size="xs" borderRadius="md" colorPalette="orange" variant="surface">
                  <MainLink
                    href="/articles/checklists-and-dynamic-lists"
                    trackEvent="dynamic-list-badge"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35em' }}
                  >
                    <NextImage
                      src={DynamicIcon}
                      alt=""
                      width={9}
                      height={9}
                      style={{ display: 'inline-block' }}
                    />
                    {getNoun(userList)}
                  </MainLink>
                </Badge>
              )}
            </HStack>

            <Heading as={headingAs} size="sm" lineHeight="1.25" textWrap="balance">
              {userList.name}
            </Heading>
          </Stack>
        </HStack>
      </Box>

      {/* Body: collapsible description + compact curator & actions footer */}
      <Stack gap={3} p={3.5}>
        {userList.description && (
          <Box>
            <Box
              fontSize="xs"
              color="whiteAlpha.800"
              lineHeight="1.55"
              css={{
                '& a': {
                  color: linkColor,
                  fontWeight: 600,
                  textDecoration: 'underline',
                  textUnderlineOffset: '2px',
                },
                '& p + p': { marginTop: '0.45rem' },
                ...(isLongDescription && !expanded
                  ? {
                      display: '-webkit-box',
                      WebkitLineClamp: 4,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }
                  : {}),
              }}
            >
              <Markdown>{userList.description}</Markdown>
            </Box>
            {isLongDescription && (
              <Button
                size="2xs"
                variant="plain"
                color={linkColor}
                mt={1.5}
                p={0}
                h="auto"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? t('Search.show-less') : t('Search.show-more')}
                <Icon as={expanded ? LuChevronUp : LuChevronDown} ml={0.5} />
              </Button>
            )}
          </Box>
        )}

        <Flex
          pt={userList.description ? 2.5 : 0}
          borderTopWidth={userList.description ? '1px' : 0}
          borderColor="whiteAlpha.100"
          justifyContent="space-between"
          alignItems="center"
          gap={2}
        >
          {userList.owner.username ? (
            <Text fontSize="xs" color="whiteAlpha.600" truncate>
              {t.rich('Lists.by', {
                Link: (chunk) => (
                  <Link asChild fontWeight="semibold" color="whiteAlpha.800">
                    <MainLink href={'/lists/' + userList.owner.username}>{chunk}</MainLink>
                  </Link>
                ),
                username: userList.owner.username,
              })}
            </Text>
          ) : (
            <Box />
          )}

          <HStack gap={1.5} flex="0 0 auto">
            {!!userList.dynamicType && onOpenHistory && (
              <Tooltip.Root positioning={{ placement: 'top' }}>
                <Tooltip.Trigger asChild>
                  <IconButton
                    aria-label={t('DynamicList.dynamic-list-history')}
                    data-umami-event="dynamic-list-history"
                    size="xs"
                    bg="blackAlpha.400"
                    _hover={{ bg: 'blackAlpha.600' }}
                    borderRadius="md"
                    onClick={onOpenHistory}
                  >
                    <NextImage
                      src={DynamicIcon}
                      alt=""
                      width={12}
                      height={12}
                      style={{ display: 'inline' }}
                    />
                  </IconButton>
                </Tooltip.Trigger>
                <Tooltip.Positioner>
                  <Tooltip.Content>{t('DynamicList.dynamic-list-history')}</Tooltip.Content>
                </Tooltip.Positioner>
              </Tooltip.Root>
            )}
            <Tooltip.Root positioning={{ placement: 'top' }}>
              <Tooltip.Trigger asChild>
                <IconButton
                  aria-label={t('Layout.copy-link')}
                  data-umami-event="copy-link"
                  size="xs"
                  bg="blackAlpha.400"
                  _hover={{ bg: 'blackAlpha.600' }}
                  borderRadius="md"
                  onClick={copyLink}
                >
                  <FaShareAlt />
                </IconButton>
              </Tooltip.Trigger>
              <Tooltip.Positioner>
                <Tooltip.Content>{t('Layout.copy-link')}</Tooltip.Content>
              </Tooltip.Positioner>
            </Tooltip.Root>
          </HStack>
        </Flex>
      </Stack>
    </Box>
  );
}
