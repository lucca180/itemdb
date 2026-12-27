'use client';

import {
  Badge,
  Box,
  Flex,
  HStack,
  IconButton,
  Image as ChakraImg,
  Link,
  Text,
  useDisclosure,
} from '@chakra-ui/react';
import Color from 'color';
import dynamic from 'next/dynamic';
import { useFormatter, useTranslations } from 'next-intl';
import { FaPencilAlt } from 'react-icons/fa';
import type { UserList } from '@types';
import MainLink from '@components/Utils/MainLink';
import Image from '@components/Utils/Image';
import type { CreateListModalProps } from '@components/Modal/CreateListModal';
import { getListLink } from '@utils/list/listLink';
import icon from '@assets/logo_icon.svg';

const Markdown = dynamic(() => import('@components/Utils/Markdown'));
const CreateListModal = dynamic<CreateListModalProps>(
  () => import('@components/Modal/CreateListModal'),
  { ssr: false }
);

const HAS_MARKDOWN_SYNTAX = /[*_`~[\]]/;

type CardColorStyle = {
  light: boolean;
  bodyGradient: string;
  coverGradient: string;
  coverBg: string;
};

const cardColorCache = new Map<string, CardColorStyle>();

function getCardColorStyle(hex: string): CardColorStyle {
  const cached = cardColorCache.get(hex);
  if (cached) return cached;

  let parsed: ReturnType<typeof Color>;
  try {
    parsed = Color(hex);
  } catch {
    parsed = Color('#4A5568');
  }

  const [r, g, b] = parsed.rgb().round().array();
  const computed: CardColorStyle = {
    light: parsed.isLight(),
    bodyGradient: `linear-gradient(to top, rgba(0,0,0,0) 0, rgba(${r}, ${g}, ${b}, 0.6) 0%)`,
    coverGradient: `linear-gradient(to top, rgba(0,0,0,0) 0, rgba(${r}, ${g}, ${b}, 0.75) 0%)`,
    coverBg: `rgba(${r}, ${g}, ${b}, 0.35)`,
  };
  cardColorCache.set(hex, computed);
  return computed;
}

export type CompactOfficialListCardProps = {
  list: UserList;
  canEdit?: boolean;
  refresh?: () => void;
  trackEvent?: string;
  trackSection?: string;
};

/**
 * Reduced `UserListCard` for `/lists/official`:
 * overlapping framed cover, cached light/dark ink check, Markdown fast-path (skips `react-markdown`
 * on plain text, stays blank when description is empty), items badge, and admin edit button.
 */
export function CompactOfficialListCard({
  list,
  canEdit,
  refresh,
  trackEvent = 'official-lists-card',
  trackSection,
}: CompactOfficialListCardProps) {
  const t = useTranslations();
  const formatter = useFormatter();
  const { open, onToggle } = useDisclosure();

  const hex = list.colorHex || '#4A5568';
  const { light, bodyGradient, coverGradient, coverBg } = getCardColorStyle(hex);
  const textInk = light ? 'blackAlpha.800' : undefined;
  const mutedInk = light ? 'blackAlpha.700' : 'whiteAlpha.800';
  const description = (list.description || '').split(/[\r\n]+/)[0].trim();
  const needsMarkdown = description.length > 0 && HAS_MARKDOWN_SYNTAX.test(description);
  const href = getListLink(list);
  const trackLabel = list.slug ?? String(list.internal_id);
  const trackData = trackSection ? { section: trackSection } : undefined;

  return (
    <>
      {canEdit && open && (
        <CreateListModal list={list} isOpen={open} onClose={onToggle} refresh={refresh} />
      )}
      <Box h="100%" minW={0}>
        <Flex
          h="100%"
          minH={{ base: '104px', sm: '120px' }}
          ml={{ base: '28px', sm: '36px' }}
          p={{ base: 2.5, sm: 3 }}
          gap={{ base: 2.5, sm: 3 }}
          bg="gray.700"
          borderRadius="md"
          bgGradient={bodyGradient}
        >
          <Link
            asChild
            flex="0 0 auto"
            ml={{ base: '-36px', sm: '-48px' }}
            my="auto"
            _hover={{ textDecoration: 'none' }}
          >
            <MainLink
              href={href}
              prefetch={false}
              trackEvent={trackEvent}
              trackEventLabel={trackLabel}
              trackEventData={trackData}
            >
              <Flex
                w={{ base: '82px', sm: '100px' }}
                h={{ base: '82px', sm: '100px' }}
                borderRadius="md"
                bg="gray.700"
                bgGradient={coverGradient}
                align="center"
                justify="center"
                boxShadow="md"
              >
                <Flex
                  w={{ base: '74px', sm: '92px' }}
                  h={{ base: '74px', sm: '92px' }}
                  borderRadius="md"
                  overflow="hidden"
                  bg={coverBg}
                  align="center"
                  justify="center"
                >
                  {list.coverURL ? (
                    <ChakraImg
                      src={list.coverURL}
                      alt=""
                      loading="lazy"
                      w="100%"
                      h="100%"
                      objectFit="cover"
                    />
                  ) : (
                    <Image src={icon} width={44} style={{ opacity: 0.85 }} alt="" />
                  )}
                </Flex>
              </Flex>
            </MainLink>
          </Link>

          <Flex flexFlow="column" gap={1.5} minW={0} flex="1">
            <HStack justify="space-between" align="flex-start" gap={1.5}>
              <Link
                asChild
                color={textInk}
                fontWeight="bold"
                lineClamp={2}
                lineHeight="1.25"
                _hover={{ textDecoration: 'underline' }}
              >
                <MainLink
                  href={href}
                  prefetch={false}
                  trackEvent={trackEvent}
                  trackEventLabel={trackLabel}
                  trackEventData={trackData}
                >
                  {list.name.trim()}
                </MainLink>
              </Link>
              {canEdit && (
                <IconButton
                  onClick={onToggle}
                  size="2xs"
                  variant="subtle"
                  colorPalette="whiteAlpha"
                  aria-label="Edit List"
                  flexShrink={0}
                >
                  <FaPencilAlt />
                </IconButton>
              )}
            </HStack>

            <Text
              as="div"
              fontSize="xs"
              color={mutedInk}
              lineClamp={2}
              flex="1"
              css={{ '& a': { fontWeight: 'bold', color: 'inherit' } }}
            >
              {description &&
                (needsMarkdown ? <Markdown skipParagraph>{description}</Markdown> : description)}
            </Text>

            <Flex gap={1} flexWrap="wrap">
              <Badge colorPalette={light ? 'blackAlpha' : 'gray'} variant="solid">
                {formatter.number(list.itemCount ?? 0)} {t('General.items')}
              </Badge>
            </Flex>
          </Flex>
        </Flex>
      </Box>
    </>
  );
}
