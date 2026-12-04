'use client';

import { Box, Flex, Grid, Image, Text } from '@chakra-ui/react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FaArrowRight, FaLock, FaPlay } from 'react-icons/fa';
import { Link, useRouter } from '@i18n/navigation';
import { NEOPIAN_TYPES } from '@components/Hubs/RestockReview/generalData';
import { GeneralStories } from '@components/Hubs/RestockReview/GeneralSlides';
import type { RestockReviewData } from '@components/Hubs/RestockReview/mockData';
import { ReviewStories } from '@components/Hubs/RestockReview/ReviewStories';
import {
  DEFAULT_RESTOCK_SHOPKEEPER,
  REVIEW_RELIC_ITEMS,
  REVIEW_TYPE_ART_STRIP,
  RISE_IN_ANIMATION,
  REVIEW_YEAR,
} from '@components/Hubs/RestockReview/reviewLandingShared';
import {
  COLORS,
  bodyFont,
  displayFont,
  pixelFont,
  shopkeeperImage,
} from '@components/Hubs/RestockReview/reviewTheme';

const LOGO = '/logo_icon.svg';

type Chapter = 'general' | 'restock';
type PreviewMode = 'general' | 'restock' | 'guest';

type ReviewLandingProps = {
  year?: number;
  isLoggedIn: boolean;
  username?: string | null;
  restock: RestockReviewData | null;
};

const PreviewCard = ({
  mode,
  year,
  restock,
  handleLabel,
  onClick,
}: {
  mode: PreviewMode;
  year: number;
  restock: RestockReviewData | null;
  handleLabel: string;
  onClick: () => void;
}) => {
  const t = useTranslations('ReviewLanding');
  const tRestock = useTranslations('RestockReview');
  const tGeneral = useTranslations('ReviewGeneral');
  const format = useFormatter();

  const isGeneral = mode === 'general';
  const isRestock = mode === 'restock' && restock !== null;

  const restockShopkeeper =
    restock?.topShops?.[0]?.id != null
      ? shopkeeperImage(restock.topShops[0].id)
      : DEFAULT_RESTOCK_SHOPKEEPER;
  const restockItems = restock?.topBought?.slice(0, 3) ?? [];

  return (
    <Box position="relative" flexShrink={0}>
      {/* Decorative back card peeking behind the active preview */}
      <Box
        display={{ base: 'none', md: 'block' }}
        position="absolute"
        inset="10px -14px -10px 14px"
        borderRadius="26px"
        border={`3px solid ${COLORS.ink}`}
        bg={isGeneral ? COLORS.ink : COLORS.lime}
        transform="rotate(4.5deg)"
        pointerEvents="none"
      />

      <Flex
        as="button"
        onClick={onClick}
        direction="column"
        w={{ base: '272px', sm: '300px', lg: '332px', xl: '360px' }}
        h={{ base: '470px', sm: '515px', lg: '560px', xl: '605px' }}
        p={{ base: '16px', lg: '20px' }}
        borderRadius="26px"
        border={`3px solid ${COLORS.ink}`}
        bg={isGeneral ? COLORS.lime : isRestock ? COLORS.ink : COLORS.forest}
        color={isGeneral ? COLORS.ink : COLORS.cream}
        boxShadow={`10px 10px 0 ${COLORS.ink}`}
        transform={{ base: 'none', md: 'rotate(-2deg)' }}
        transition="transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s"
        _hover={{ transform: { base: 'translateY(-3px)', md: 'rotate(0deg) translateY(-5px)' } }}
        cursor="pointer"
        textAlign="left"
        position="relative"
        zIndex={1}
        overflow="hidden"
      >
        {/* Progress bars */}
        <Flex gap="4px" w="100%" mb="14px">
          {Array.from({ length: isGeneral ? 7 : 5 }, (_, i) => (
            <Box
              key={i}
              flex="1"
              h="3px"
              borderRadius="2px"
              bg={
                i === 0
                  ? isGeneral
                    ? COLORS.ink
                    : COLORS.lime
                  : isGeneral
                    ? 'rgba(15, 31, 24, 0.22)'
                    : 'rgba(243, 240, 230, 0.25)'
              }
            />
          ))}
        </Flex>

        {/* Mini card header */}
        <Flex align="center" justify="space-between" mb="18px">
          <Flex align="center" gap="8px">
            <Image src={LOGO} alt="" w="20px" h="20px" />
            <Text
              className={pixelFont.className}
              fontSize="11px"
              color={isGeneral ? COLORS.ink : COLORS.lime}
            >
              {isGeneral ? t('card-general-brand', { year }) : t('card-restock-brand', { year })}
            </Text>
          </Flex>
          <Text fontSize="12px" fontWeight={700} opacity={0.78}>
            {isGeneral ? t('chapter1-short') : isRestock ? handleLabel : t('chapter2-short')}
          </Text>
        </Flex>

        {isGeneral && (
          <Flex direction="column" flex="1" gap="14px">
            <Text
              className={pixelFont.className}
              fontSize="10px"
              letterSpacing="0.06em"
              opacity={0.8}
            >
              {t('chapter1-label')}
            </Text>
            <Text
              className={displayFont.className}
              fontWeight={800}
              fontSize={{ base: '34px', lg: '40px' }}
              lineHeight="0.93"
              letterSpacing="-0.03em"
            >
              {t('quiz-teaser-title')}
            </Text>

            <Grid templateColumns="repeat(2, 1fr)" gap="9px" my="4px">
              {REVIEW_TYPE_ART_STRIP.map((src) => (
                <Box
                  key={src}
                  h={{ base: '76px', lg: '94px' }}
                  borderRadius="12px"
                  overflow="hidden"
                  border={`2px solid ${COLORS.ink}`}
                  bg={COLORS.panel}
                >
                  <Image src={src} alt="" w="100%" h="100%" objectFit="cover" />
                </Box>
              ))}
            </Grid>

            <Text fontSize="13px" fontWeight={700} opacity={0.84}>
              {NEOPIAN_TYPES.map((type) => tGeneral(`type-${type}`)).join(' · ')}
            </Text>

            <Box flex="1" />

            <Flex
              align="center"
              justify="center"
              gap="8px"
              py="12px"
              borderRadius="999px"
              bg={COLORS.ink}
              color={COLORS.lime}
              fontSize="14px"
              fontWeight={800}
            >
              <FaPlay size={11} />
              {t('tap-to-start')}
            </Flex>
          </Flex>
        )}

        {isRestock && (
          <Flex direction="column" flex="1" gap="14px">
            <Text className={pixelFont.className} fontSize="10px" color={COLORS.lime}>
              {t('chapter2-label')}
            </Text>
            <Box
              h={{ base: '138px', lg: '168px' }}
              borderRadius="14px"
              overflow="hidden"
              border={`2px solid ${COLORS.lime}`}
              bg={COLORS.panel}
              position="relative"
            >
              <Image src={restockShopkeeper} alt="" w="100%" h="100%" objectFit="cover" />
              <Box
                position="absolute"
                inset="0"
                background="linear-gradient(180deg, transparent 38%, rgba(15,31,24,0.92) 100%)"
              />
              <Text
                position="absolute"
                bottom="10px"
                left="12px"
                className={displayFont.className}
                fontWeight={800}
                fontSize={{ base: '22px', lg: '26px' }}
                color={COLORS.lime}
              >
                {t('restock-teaser-stat', {
                  hours: format.number(restock.hours),
                  sessions: format.number(restock.sessions),
                })}
              </Text>
            </Box>

            <Text fontSize="15px" fontWeight={700} color={COLORS.cream}>
              {t('restock-teaser-sub', { type: tRestock(`type-${restock.type}`) })}
            </Text>

            {restockItems.length > 0 && (
              <Flex gap="10px" mt="2px">
                {restockItems.map((item) => (
                  <Box
                    key={item.name}
                    flex="1"
                    p="8px"
                    borderRadius="12px"
                    bg="rgba(243, 240, 230, 0.08)"
                    display="flex"
                    justifyContent="center"
                  >
                    <Image src={item.image} alt={item.name} w="46px" h="46px" borderRadius="6px" />
                  </Box>
                ))}
              </Flex>
            )}

            <Box flex="1" />

            <Flex
              align="center"
              justify="center"
              gap="8px"
              py="12px"
              borderRadius="999px"
              bg={COLORS.lime}
              color={COLORS.ink}
              fontSize="14px"
              fontWeight={800}
            >
              <FaPlay size={11} />
              {t('tap-to-start')}
            </Flex>
          </Flex>
        )}

        {mode === 'guest' && (
          <Flex
            direction="column"
            flex="1"
            align="center"
            justify="center"
            textAlign="center"
            gap="16px"
          >
            <Flex
              w="84px"
              h="84px"
              borderRadius="22px"
              bg={COLORS.ink}
              color={COLORS.lime}
              align="center"
              justify="center"
              border={`2px solid ${COLORS.lime}`}
            >
              <FaLock size={28} />
            </Flex>
            <Text className={displayFont.className} fontWeight={800} fontSize="30px" lineHeight="1">
              {t('guest-card-title', { year })}
            </Text>
            <Text fontSize="14px" lineHeight="1.5" color={COLORS.cream} opacity={0.86}>
              {t('guest-card-desc')}
            </Text>
            <Flex
              mt="6px"
              px="22px"
              py="12px"
              borderRadius="999px"
              bg={COLORS.lime}
              color={COLORS.ink}
              fontSize="14px"
              fontWeight={800}
            >
              {t('guest-card-cta')} →
            </Flex>
          </Flex>
        )}
      </Flex>
    </Box>
  );
};

export const ReviewLanding = ({
  year = REVIEW_YEAR,
  isLoggedIn,
  username,
  restock,
}: ReviewLandingProps) => {
  const t = useTranslations('ReviewLanding');
  const router = useRouter();
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [hovered, setHovered] = useState<PreviewMode>('general');

  const openChapter = (next: Chapter | null) => {
    setChapter(next);
    window.scrollTo({ top: 0 });
  };

  if (chapter === 'general') {
    return (
      <GeneralStories
        demo={false}
        onExit={() => openChapter(null)}
        onNextChapter={restock ? () => openChapter('restock') : undefined}
      />
    );
  }

  if (chapter === 'restock' && restock) {
    return <ReviewStories data={restock} demo={false} onExit={() => openChapter(null)} />;
  }

  const displayHandle = restock?.username || username;
  const handleLabel = displayHandle ? `@${displayHandle}` : t('default-handle');

  const activePreview: PreviewMode =
    hovered === 'restock' && !restock
      ? !isLoggedIn
        ? 'guest'
        : 'general'
      : hovered === 'guest' && isLoggedIn
        ? 'general'
        : hovered;

  const subtitle = restock
    ? t('sub-restock', { year })
    : isLoggedIn
      ? t('sub-general', { year })
      : t('sub-guest', { year });

  const handlePreviewClick = () => {
    if (activePreview === 'general') openChapter('general');
    else if (activePreview === 'restock' && restock) openChapter('restock');
    else router.push('/login?redirect=/review');
  };

  return (
    <Box className={bodyFont.className} mb="-24px">
      <Flex
        w="100vw"
        ml="calc(50% - 50vw)"
        minH={{ base: 'calc(100vh - 130px)', md: 'calc(100vh - 142px)' }}
        direction="column"
        justify="space-between"
        bg={COLORS.cream}
        color={COLORS.ink}
        borderTop={`3px solid ${COLORS.ink}`}
        position="relative"
        overflow="hidden"
      >
        {/* Subtle graphic poster background textures */}
        <Box
          position="absolute"
          inset="0"
          opacity={0.18}
          backgroundImage="radial-gradient(rgba(15, 31, 24, 0.35) 1px, transparent 1px)"
          backgroundSize="24px 24px"
          pointerEvents="none"
        />
        <Box
          position="absolute"
          top="-140px"
          right="-120px"
          w={{ base: '320px', lg: '560px' }}
          h={{ base: '320px', lg: '560px' }}
          borderRadius="50%"
          bg="rgba(210, 255, 114, 0.55)"
          pointerEvents="none"
        />
        <Box
          position="absolute"
          bottom="-160px"
          left="-120px"
          w={{ base: '260px', lg: '440px' }}
          h={{ base: '260px', lg: '440px' }}
          borderRadius="50%"
          bg="rgba(210, 255, 114, 0.35)"
          pointerEvents="none"
        />

        {/* Top editorial rule bar */}
        <Flex
          w="100%"
          maxW="1360px"
          mx="auto"
          px={{ base: '20px', md: '44px', xl: '64px' }}
          pt={{ base: '20px', md: '26px' }}
          pb="16px"
          align="center"
          justify="space-between"
          gap="12px"
          wrap="wrap"
          borderBottom="2px solid rgba(15, 31, 24, 0.14)"
          position="relative"
          zIndex={2}
        >
          <Flex
            align="center"
            gap="8px"
            px="12px"
            py="6px"
            borderRadius="8px"
            bg={COLORS.ink}
            color={COLORS.lime}
          >
            <Image src={LOGO} alt="" w="18px" h="18px" />
            <Text className={pixelFont.className} fontSize="11px" letterSpacing="0.06em">
              {t('brand', { year })}
            </Text>
          </Flex>

          <Text
            className={pixelFont.className}
            fontSize="11px"
            letterSpacing="0.08em"
            color={COLORS.forest}
          >
            {t('period', { year })}
          </Text>

          <Text
            className={pixelFont.className}
            fontSize="11px"
            color={COLORS.ink}
            bg={COLORS.lime}
            border={`2px solid ${COLORS.ink}`}
            px="10px"
            py="4px"
            borderRadius="999px"
          >
            {handleLabel}
          </Text>
        </Flex>

        {/* Main full-width split stage */}
        <Flex
          {...RISE_IN_ANIMATION}
          flex="1"
          align="center"
          w="100%"
          maxW="1360px"
          mx="auto"
          px={{ base: '20px', md: '44px', xl: '64px' }}
          py={{ base: '28px', md: '40px' }}
          position="relative"
          zIndex={2}
        >
          <Grid
            templateColumns={{ base: '1fr', md: '1.15fr 0.85fr' }}
            gap={{ base: '36px', md: '48px', xl: '72px' }}
            alignItems="center"
            w="100%"
          >
            {/* Left monumental poster column */}
            <Flex direction="column" gap={{ base: '18px', lg: '24px' }}>
              <Flex direction="column" gap="4px">
                <Text
                  className={displayFont.className}
                  fontWeight={800}
                  fontSize={{ base: '56px', sm: '76px', lg: '96px', xl: '112px' }}
                  lineHeight="0.86"
                  letterSpacing="-0.045em"
                >
                  {t('hero-title')}
                </Text>
                <Flex align="center" gap={{ base: '12px', lg: '18px' }} wrap="wrap">
                  <Box
                    display="inline-flex"
                    px={{ base: '16px', lg: '24px' }}
                    py="4px"
                    borderRadius={{ base: '14px', lg: '18px' }}
                    bg={COLORS.lime}
                    border={`3px solid ${COLORS.ink}`}
                    boxShadow={`6px 6px 0 ${COLORS.ink}`}
                    transform="rotate(-1.5deg)"
                  >
                    <Text
                      className={displayFont.className}
                      fontWeight={800}
                      fontSize={{ base: '56px', sm: '76px', lg: '96px', xl: '112px' }}
                      lineHeight="0.9"
                      letterSpacing="-0.045em"
                    >
                      {year}
                    </Text>
                  </Box>

                  <Flex direction="column" gap="4px" display={{ base: 'none', lg: 'flex' }}>
                    <Flex gap="6px">
                      {REVIEW_RELIC_ITEMS.map((item) => (
                        <Image
                          key={item.name}
                          src={item.image}
                          alt={item.name}
                          w="38px"
                          h="38px"
                          borderRadius="10px"
                          bg="#FFFFFF"
                          border={`2px solid ${COLORS.ink}`}
                          p="3px"
                        />
                      ))}
                    </Flex>
                    <Text className={pixelFont.className} fontSize="10px" color={COLORS.forest}>
                      {t('headline-badge')}
                    </Text>
                  </Flex>
                </Flex>
              </Flex>

              <Text
                fontSize={{ base: '16px', md: '18px', xl: '20px' }}
                lineHeight="1.48"
                color={COLORS.mutedDark}
                maxW="560px"
              >
                {subtitle}
              </Text>

              {/* Stacked brutalist chapter triggers */}
              <Flex direction="column" gap="14px" maxW="600px" mt="2px">
                <Flex
                  as="button"
                  align="center"
                  justify="space-between"
                  gap="16px"
                  p={{ base: '16px 20px', lg: '20px 24px' }}
                  borderRadius="18px"
                  bg={activePreview === 'general' ? COLORS.lime : '#FFFFFF'}
                  color={COLORS.ink}
                  border={`2.5px solid ${COLORS.ink}`}
                  boxShadow={`5px 5px 0 ${COLORS.ink}`}
                  textAlign="left"
                  cursor="pointer"
                  transition="transform 0.14s, box-shadow 0.14s, background-color 0.14s"
                  _hover={{
                    transform: 'translate(-2px, -2px)',
                    boxShadow: `7px 7px 0 ${COLORS.ink}`,
                  }}
                  onMouseEnter={() => setHovered('general')}
                  onFocus={() => setHovered('general')}
                  onClick={() => openChapter('general')}
                >
                  <Flex align="center" gap="16px" minW={0}>
                    <Text
                      className={displayFont.className}
                      fontWeight={800}
                      fontSize={{ base: '32px', lg: '38px' }}
                      lineHeight="1"
                      opacity={0.32}
                    >
                      01
                    </Text>
                    <Flex direction="column" gap="2px" minW={0}>
                      <Text
                        className={displayFont.className}
                        fontWeight={800}
                        fontSize={{ base: '22px', lg: '26px' }}
                        lineHeight="1.08"
                      >
                        {t('chapter1-title', { year })}
                      </Text>
                      <Text fontSize={{ base: '13px', lg: '14px' }} color={COLORS.mutedDark}>
                        {t('chapter1-meta')}
                      </Text>
                    </Flex>
                  </Flex>
                  <Flex
                    w={{ base: '38px', lg: '44px' }}
                    h={{ base: '38px', lg: '44px' }}
                    borderRadius="999px"
                    bg={COLORS.ink}
                    color={COLORS.lime}
                    align="center"
                    justify="center"
                    flexShrink={0}
                  >
                    <FaArrowRight size={14} />
                  </Flex>
                </Flex>

                {restock && (
                  <Flex
                    as="button"
                    align="center"
                    justify="space-between"
                    gap="16px"
                    p={{ base: '16px 20px', lg: '20px 24px' }}
                    borderRadius="18px"
                    bg={activePreview === 'restock' ? COLORS.ink : '#FFFFFF'}
                    color={activePreview === 'restock' ? COLORS.cream : COLORS.ink}
                    border={`2.5px solid ${COLORS.ink}`}
                    boxShadow={`5px 5px 0 ${COLORS.ink}`}
                    textAlign="left"
                    cursor="pointer"
                    transition="transform 0.14s, box-shadow 0.14s, background-color 0.14s"
                    _hover={{
                      transform: 'translate(-2px, -2px)',
                      boxShadow: `7px 7px 0 ${COLORS.ink}`,
                    }}
                    onMouseEnter={() => setHovered('restock')}
                    onFocus={() => setHovered('restock')}
                    onClick={() => openChapter('restock')}
                  >
                    <Flex align="center" gap="16px" minW={0}>
                      <Text
                        className={displayFont.className}
                        fontWeight={800}
                        fontSize={{ base: '32px', lg: '38px' }}
                        lineHeight="1"
                        color={activePreview === 'restock' ? COLORS.lime : COLORS.ink}
                        opacity={activePreview === 'restock' ? 0.9 : 0.32}
                      >
                        02
                      </Text>
                      <Flex direction="column" gap="2px" minW={0}>
                        <Text
                          className={displayFont.className}
                          fontWeight={800}
                          fontSize={{ base: '22px', lg: '26px' }}
                          lineHeight="1.08"
                        >
                          {t('chapter2-title', { year })}
                        </Text>
                        <Text
                          fontSize={{ base: '13px', lg: '14px' }}
                          color={activePreview === 'restock' ? COLORS.muted : COLORS.mutedDark}
                        >
                          {t('chapter2-meta', { username: restock.username })}
                        </Text>
                      </Flex>
                    </Flex>
                    <Flex
                      w={{ base: '38px', lg: '44px' }}
                      h={{ base: '38px', lg: '44px' }}
                      borderRadius="999px"
                      bg={activePreview === 'restock' ? COLORS.lime : COLORS.ink}
                      color={activePreview === 'restock' ? COLORS.ink : COLORS.lime}
                      align="center"
                      justify="center"
                      flexShrink={0}
                    >
                      <FaArrowRight size={14} />
                    </Flex>
                  </Flex>
                )}

                {!isLoggedIn && (
                  <Link href="/login?redirect=/review">
                    <Flex
                      align="center"
                      justify="space-between"
                      gap="14px"
                      p={{ base: '15px 18px', lg: '18px 22px' }}
                      borderRadius="18px"
                      bg={activePreview === 'guest' ? COLORS.forest : 'rgba(255,255,255,0.6)'}
                      color={activePreview === 'guest' ? COLORS.cream : COLORS.ink}
                      border={`2.5px dashed ${COLORS.ink}`}
                      textAlign="left"
                      cursor="pointer"
                      transition="all 0.15s"
                      _hover={{ bg: COLORS.forest, color: COLORS.cream }}
                      onMouseEnter={() => setHovered('guest')}
                      onFocus={() => setHovered('guest')}
                    >
                      <Flex align="center" gap="14px">
                        <FaLock size={16} />
                        <Flex direction="column" gap="2px">
                          <Text fontSize={{ base: '15px', lg: '16px' }} fontWeight={800}>
                            {t('guest-card-title', { year })}
                          </Text>
                          <Text fontSize="13px" opacity={0.82}>
                            {t('guest-inline-action')}
                          </Text>
                        </Flex>
                      </Flex>
                      <FaArrowRight size={14} />
                    </Flex>
                  </Link>
                )}
              </Flex>

              <Text
                fontSize="13px"
                color={COLORS.mutedDark}
                display={{ base: 'none', md: 'block' }}
              >
                {t('preview-note')}
              </Text>
            </Flex>

            {/* Right live preview card */}
            <Flex direction="column" align="center" justify="center">
              <PreviewCard
                mode={activePreview}
                year={year}
                restock={restock}
                handleLabel={handleLabel}
                onClick={handlePreviewClick}
              />
            </Flex>
          </Grid>
        </Flex>
      </Flex>
    </Box>
  );
};
