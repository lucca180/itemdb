'use client';

import { Box, Button, Flex, Grid, Image, Text } from '@chakra-ui/react';
import { useToPng } from '@hugocxl/react-to-image';
import type { Options as ImageOptions } from 'html-to-image/lib/types';
import { useTranslations } from 'next-intl';
import { ReactNode, Ref, useRef, useState } from 'react';
import { FaCopy, FaDownload, FaShareAlt } from 'react-icons/fa';
import { useReviewTrack } from '@components/Hubs/RestockReview/reviewAnalytics';
import {
  RestockReviewData,
  ReviewItem,
  getLongestStreak,
} from '@components/Hubs/RestockReview/mockData';
import {
  Display,
  HeroImage,
  SlideProps,
  TypeHero,
  TypeScore,
  useRestockTypeHero,
  useReviewFormat,
  useTypeContent,
} from '@components/Hubs/RestockReview/ReviewSlides';
import {
  COLORS,
  SLIDE_HEIGHT,
  SLIDE_WIDTH,
  bodyFont,
  displayFont,
  pixelFont,
} from '@components/Hubs/RestockReview/reviewTheme';
import { useToast } from '@utils/theme/toast';
import { restockShopInfo } from '@utils/utils';

const LOGO = '/logo_icon.svg';
const SHARE_PIXEL_RATIO = 1080 / SLIDE_WIDTH;

/**
 * The 1080x1920 story image of a type, drawn at 405x720: a collectible trading card with the type
 * art, a flavor text and the score of every type as the card stats. Both chapters use it.
 */
export const TypeTradingCard = ({
  innerRef,
  header,
  name,
  year,
  hero,
  heroHeight,
  flavor,
  statsTitle,
  stats,
  highlightFirst,
  after,
  footer,
}: {
  innerRef?: Ref<HTMLDivElement>;
  header: ReactNode;
  name: string;
  year: number;
  hero: TypeHero;
  heroHeight: number;
  flavor: string;
  statsTitle: string;
  /** `value` is 0-100. */
  stats: TypeScore[];
  /** Highlights the first stat (the user's type). */
  highlightFirst: boolean;
  /** Below the card, above the footer. */
  after?: ReactNode;
  footer: ReactNode;
}) => (
  <Flex
    ref={innerRef}
    className={bodyFont.className}
    w={`${SLIDE_WIDTH}px`}
    h={`${SLIDE_HEIGHT}px`}
    direction="column"
    position="relative"
    bg={COLORS.forest}
    color={COLORS.cream}
    overflow="hidden"
  >
    <Box
      position="absolute"
      inset="0"
      background="repeating-linear-gradient(45deg, rgba(210, 255, 114, 0.07) 0 12px, transparent 12px 24px)"
    />
    <Flex direction="column" gap="16px" flex="1" p="24px 26px 22px" position="relative">
      {header}
      <Box
        flex="1"
        p="10px"
        mt="4px"
        borderRadius="20px"
        bg={COLORS.lime}
        boxShadow="0 18px 40px rgba(0, 0, 0, 0.45)"
        transform="rotate(-2deg)"
      >
        <Flex
          direction="column"
          h="100%"
          borderRadius="13px"
          border={`3px solid ${COLORS.ink}`}
          bg={COLORS.cream}
          color={COLORS.ink}
          overflow="hidden"
        >
          <Flex
            align="center"
            justify="space-between"
            gap="8px"
            px="12px"
            py="8px"
            bg={COLORS.ink}
            color={COLORS.lime}
          >
            <Display size="30px" lineHeight="1" fit>
              {name}
            </Display>
            <Text className={pixelFont.className} fontSize="10px" flexShrink={0}>
              {year}
            </Text>
          </Flex>
          <Box
            position="relative"
            h={`${heroHeight}px`}
            flexShrink={0}
            bg={COLORS.panel}
            borderBottom={`3px solid ${COLORS.ink}`}
            overflow="hidden"
          >
            <HeroImage hero={hero} />
          </Box>
          <Flex direction="column" gap="10px" p="12px 14px" flex="1">
            <Text fontSize="13px" fontWeight={700} fontStyle="italic" lineHeight="1.35">
              “{flavor}”
            </Text>
            <Flex direction="column" gap="6px" mt="auto">
              <Text className={pixelFont.className} fontSize="10px" letterSpacing="0.06em">
                {statsTitle}
              </Text>
              {stats.map((stat, i) => {
                const highlight = highlightFirst && i === 0;
                return (
                  <Grid
                    key={stat.name}
                    templateColumns="118px 1fr 34px"
                    gap="8px"
                    alignItems="center"
                  >
                    <Text fontSize="12px" fontWeight={highlight ? 800 : 500} truncate>
                      {stat.name}
                    </Text>
                    <Box h="8px" borderRadius="4px" bg="rgba(15, 31, 24, 0.12)" overflow="hidden">
                      <Box
                        h="100%"
                        w={`${Math.max(stat.value, 3)}%`}
                        borderRadius="4px"
                        bg={highlight ? COLORS.forest : COLORS.heat[2]}
                      />
                    </Box>
                    <Text fontSize="11px" fontWeight={700} textAlign="right">
                      {stat.label}
                    </Text>
                  </Grid>
                );
              })}
            </Flex>
          </Flex>
        </Flex>
      </Box>
      {after}
      {footer}
    </Flex>
  </Flex>
);

/** Logo and chapter name on the left, `aside` (e.g. the username) on the right. */
export const ShareHeader = ({ brand, aside }: { brand: string; aside?: string }) => (
  <Flex align="center" justify="space-between">
    <Flex align="center" gap="8px">
      <Image src={LOGO} alt="" w="24px" h="24px" />
      <Text
        className={pixelFont.className}
        fontSize="11px"
        letterSpacing="0.06em"
        color={COLORS.lime}
      >
        {brand}
      </Text>
    </Flex>
    {aside && (
      <Text fontSize="13px" fontWeight={500}>
        {aside}
      </Text>
    )}
  </Flex>
);

export const ShareFooter = ({ url, note }: { url: string; note?: string }) => (
  <Flex
    align="center"
    justify="space-between"
    pt="12px"
    borderTop="1px solid rgba(243, 240, 230, 0.25)"
  >
    <Text fontSize="14px" fontWeight={700}>
      {url}
    </Text>
    {note && (
      <Text fontSize="12px" color={COLORS.muted}>
        {note}
      </Text>
    )}
  </Flex>
);

type ShareCardProps = {
  data: RestockReviewData;
  innerRef?: Ref<HTMLDivElement>;
};

const ShareHeroImage = ({ hero }: { hero: TypeHero }) => {
  if (hero.fit === 'cover') {
    return (
      <Image
        src={hero.src}
        alt={hero.alt}
        position="absolute"
        inset="0"
        w="100%"
        h="100%"
        objectFit="cover"
        objectPosition={hero.position ?? 'center'}
      />
    );
  }

  return (
    <>
      <Image
        src={hero.src}
        alt=""
        position="absolute"
        inset="-20px"
        w="calc(100% + 40px)"
        h="calc(100% + 40px)"
        objectFit="cover"
        filter="blur(12px) brightness(0.55)"
      />
      <Image
        src={hero.src}
        alt={hero.alt}
        position="absolute"
        top="8px"
        left="8px"
        w="calc(100% - 16px)"
        h="calc(100% - 16px)"
        objectFit="contain"
      />
    </>
  );
};

const ShareItemThumb = ({ item, dashed = false }: { item: ReviewItem; dashed?: boolean }) => (
  <Box
    w="36px"
    h="36px"
    flexShrink={0}
    bg={COLORS.cream}
    p="3px"
    borderRadius={dashed ? '4px' : '8px'}
    border={dashed ? `2px dashed ${COLORS.ink}` : `1.5px solid ${COLORS.ink}`}
    display="flex"
    alignItems="center"
    justifyContent="center"
    overflow="hidden"
  >
    <Image src={item.image} alt={item.name} w="100%" h="100%" objectFit="contain" />
  </Box>
);

const ShareStatCell = ({
  label,
  value,
  sub,
  textValue,
}: {
  label: string;
  value?: string;
  sub: string;
  textValue?: string;
}) => (
  <Flex
    direction="column"
    p="7px 9px"
    borderRadius="9px"
    bg="rgba(15, 31, 24, 0.07)"
    border="1px solid rgba(15, 31, 24, 0.14)"
    minW={0}
  >
    <Text className={pixelFont.className} fontSize="8px" color={COLORS.forest}>
      {label}
    </Text>
    {textValue ? (
      <Text
        className={displayFont.className}
        fontWeight={800}
        fontSize="14px"
        lineHeight="22px"
        truncate
      >
        {textValue}
      </Text>
    ) : (
      <Display size="21px" lineHeight="22px" singleLine>
        {value}
      </Display>
    )}
    <Text fontSize="10px" color={COLORS.mutedDark} truncate>
      {sub}
    </Text>
  </Flex>
);

/**
 * The 1080x1920 story image of the Restock chapter, drawn at 405x720: a tilted trading card with
 * the type art, flavor text and user stats, plus a dark trophy dock for the top buy and favorite.
 */
export const ShareCard = ({ data, innerRef }: ShareCardProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const content = useTypeContent(data);
  const hero = useRestockTypeHero(data);
  const streak = getLongestStreak(data.daily);
  const activeDays = data.daily.filter((v) => v > 0).length;
  const topShop = data.topShops[0];
  const topShopName = topShop ? (restockShopInfo[String(topShop.id)]?.name ?? '') : '';
  const topBuy = data.topBought[0];

  return (
    <Flex
      ref={innerRef}
      className={bodyFont.className}
      w={`${SLIDE_WIDTH}px`}
      h={`${SLIDE_HEIGHT}px`}
      direction="column"
      position="relative"
      bg={COLORS.forest}
      color={COLORS.cream}
      overflow="hidden"
    >
      <Box
        position="absolute"
        inset="0"
        background="repeating-linear-gradient(45deg, rgba(210, 255, 114, 0.07) 0 12px, transparent 12px 24px)"
      />
      <Flex direction="column" gap="14px" flex="1" p="22px 24px 20px" position="relative">
        <ShareHeader brand={t('brand', { year: data.year })} aside={`@${data.username}`} />

        <Box
          flex="1"
          minH={0}
          p="9px"
          borderRadius="20px"
          bg={COLORS.lime}
          boxShadow="0 16px 34px rgba(0, 0, 0, 0.42)"
          transform="rotate(-1.8deg)"
        >
          <Flex
            direction="column"
            h="100%"
            borderRadius="13px"
            border={`3px solid ${COLORS.ink}`}
            bg={COLORS.cream}
            color={COLORS.ink}
            overflow="hidden"
          >
            <Flex
              align="center"
              justify="space-between"
              gap="8px"
              px="12px"
              py="7px"
              bg={COLORS.ink}
              color={COLORS.lime}
            >
              <Display size="28px" lineHeight="1" fit>
                {t(`type-${data.type}`)}
              </Display>
              <Text className={pixelFont.className} fontSize="10px" flexShrink={0}>
                {data.year}
              </Text>
            </Flex>

            <Box
              position="relative"
              h="146px"
              flexShrink={0}
              bg={COLORS.panel}
              borderBottom={`3px solid ${COLORS.ink}`}
              overflow="hidden"
            >
              <ShareHeroImage hero={hero} />
            </Box>

            <Flex direction="column" gap="10px" p="11px 13px" flex="1" justify="space-between">
              <Text fontSize="12.5px" fontWeight={700} fontStyle="italic" lineHeight="1.32">
                “{content.text}”
              </Text>

              <Grid templateColumns="repeat(2, minmax(0, 1fr))" gap="7px">
                <ShareStatCell
                  label={t('story-hours')}
                  value={t('hours-value', { hours: f.hours(data.hours) })}
                  sub={`${t('chip-sessions', { count: data.sessions })} · ${f.number(data.avgSessionMinutes)}m`}
                />
                <ShareStatCell
                  label={t('story-bought')}
                  value={`${f.compact(data.totalBoughtValue)} NP`}
                  sub={t('story-refreshes', {
                    count: data.refreshes,
                    value: f.compact(data.refreshes),
                  })}
                />
                <ShareStatCell
                  label={t('story-top-shop')}
                  textValue={topShopName}
                  sub={`${f.percent(data.topShopShare * 100)} · ${t('chip-shops', { count: data.shops })}`}
                />
                <ShareStatCell
                  label={data.fastest ? t('story-fastest') : t('story-reaction')}
                  value={f.seconds(data.fastest ? data.fastest.seconds : data.avgReactionSeconds)}
                  sub={t('story-streak', {
                    active: activeDays,
                    total: data.daily.length,
                    streak: streak.length,
                  })}
                />
              </Grid>
            </Flex>
          </Flex>
        </Box>

        <Flex
          direction="column"
          gap="8px"
          p="11px 12px"
          borderRadius="14px"
          bg={COLORS.ink}
          border="1.5px solid rgba(210, 255, 114, 0.32)"
          boxShadow="0 10px 24px rgba(0, 0, 0, 0.35)"
        >
          {topBuy && (
            <>
              <Flex align="center" gap="9px">
                <ShareItemThumb item={topBuy} dashed />
                <Flex direction="column" flex="1" minW={0} gap="1px">
                  <Text className={pixelFont.className} fontSize="8px" color={COLORS.lime}>
                    {t('story-top-buy')}
                  </Text>
                  <Text fontSize="12px" fontWeight={700} color={COLORS.cream} truncate>
                    {topBuy.name}
                  </Text>
                </Flex>
                <Text
                  className={displayFont.className}
                  fontWeight={800}
                  fontSize="15px"
                  color={COLORS.lime}
                  whiteSpace="nowrap"
                >
                  {f.compact(topBuy.price)} NP
                </Text>
              </Flex>
              <Box h="1px" bg="rgba(243, 240, 230, 0.12)" />
            </>
          )}

          <Flex align="center" gap="9px">
            <ShareItemThumb item={data.favorite.item} />
            <Flex direction="column" flex="1" minW={0} gap="1px">
              <Text className={pixelFont.className} fontSize="8px" color={COLORS.muted}>
                {t('story-favorite')}
              </Text>
              <Text fontSize="12px" fontWeight={700} color={COLORS.cream} truncate>
                {data.favorite.item.name}
              </Text>
            </Flex>
            <Text
              className={displayFont.className}
              fontWeight={800}
              fontSize="15px"
              color={COLORS.cream}
              whiteSpace="nowrap"
            >
              ×{f.number(data.favorite.count)}
            </Text>
          </Flex>
        </Flex>

        <ShareFooter
          url="itemdb.com.br/restock"
          note={t('date-range', { start: f.day(data.periodStart), end: f.day(data.periodEnd) })}
        />
      </Flex>
    </Flex>
  );
};

type ShareAction = 'download' | 'copy' | 'share';

type ShareImageOptions = {
  fileName: string;
  title: string;
  text: string;
  /** Extra html-to-image options, e.g. the size of the image. */
  imageOptions?: ImageOptions;
  /** Sent with the `review-share` event: which image (slide or story card) and slide number. */
  trackData: { image: 'slide' | 'card'; slide?: number };
};

/** Renders the element behind `cardRef` to a 1080px wide PNG and downloads, copies or shares it. */
export const useShareImage = ({
  fileName,
  title,
  text,
  imageOptions,
  trackData,
}: ShareImageOptions) => {
  const t = useTranslations();
  const track = useReviewTrack();
  const toast = useToast();
  const action = useRef<ShareAction>('download');
  const [pending, setPending] = useState<ShareAction | null>(null);

  const [state, convert, cardRef] = useToPng<HTMLDivElement>({
    ...imageOptions,
    pixelRatio: SHARE_PIXEL_RATIO,
    onSuccess: (dataUrl) => handleImage(dataUrl),
    onError: (err) => {
      console.error(err);
      showError();
    },
  });

  const showError = () =>
    toast({
      id: 'restock-review-share-error',
      title: 'Error',
      description: t('General.an-error-occured-please-try-again-later'),
      status: 'error',
      duration: 5000,
    });

  // only once the image really left: a cancelled share sheet doesn't count
  const trackShared = () => track('review-share', { action: action.current, ...trackData });

  const handleImage = async (dataUrl: string) => {
    try {
      if (action.current === 'download') {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = dataUrl;
        link.click();
        trackShared();
        return;
      }

      const blob = await (await fetch(dataUrl)).blob();

      if (action.current === 'copy') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        trackShared();
        toast({
          id: 'restock-review-copied',
          title: t('General.success'),
          description: t('Restock.image-copied-to-clipboard'),
          status: 'success',
          duration: 5000,
        });
        return;
      }

      const shareData = {
        files: [new File([blob], fileName, { type: blob.type })],
        title,
        text,
      };
      if (!navigator.canShare?.(shareData)) throw new Error('Web Share API not supported');
      await navigator.share(shareData);
      trackShared();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error(err);
      showError();
    }
  };

  const run = (next: ShareAction) => {
    action.current = next;
    setPending(next);
    convert();
  };

  return { cardRef, run, isLoading: state.isLoading, pending };
};

/** Small preview of the story image plus the download, copy and share buttons. */
export const SharePreview = ({
  share,
  children,
}: {
  share: ReturnType<typeof useShareImage>;
  children: ReactNode;
}) => {
  const t = useTranslations('RestockReview');
  const { run, isLoading, pending } = share;

  return (
    <>
      <Flex justify="center">
        <Box
          w={`${SLIDE_WIDTH / 2}px`}
          h={`${SLIDE_HEIGHT / 2}px`}
          overflow="hidden"
          borderRadius="12px"
          boxShadow="0 0 0 1px rgba(243, 240, 230, 0.25)"
        >
          <Box
            w={`${SLIDE_WIDTH}px`}
            h={`${SLIDE_HEIGHT}px`}
            transform="scale(0.5)"
            transformOrigin="top left"
          >
            {children}
          </Box>
        </Box>
      </Flex>
      <Grid templateColumns="repeat(3, minmax(0, 1fr))" gap="8px">
        <Button
          minH="48px"
          borderRadius="12px"
          bg={COLORS.lime}
          color={COLORS.ink}
          fontWeight={700}
          loading={isLoading && pending === 'download'}
          onClick={() => run('download')}
        >
          <FaDownload /> {t('download')}
        </Button>
        <Button
          minH="48px"
          borderRadius="12px"
          variant="outline"
          borderColor="rgba(243, 240, 230, 0.35)"
          color={COLORS.cream}
          fontWeight={700}
          loading={isLoading && pending === 'copy'}
          onClick={() => run('copy')}
        >
          <FaCopy /> {t('copy')}
        </Button>
        <Button
          minH="48px"
          borderRadius="12px"
          variant="outline"
          borderColor="rgba(243, 240, 230, 0.35)"
          color={COLORS.cream}
          fontWeight={700}
          loading={isLoading && pending === 'share'}
          onClick={() => run('share')}
        >
          <FaShareAlt /> {t('share')}
        </Button>
      </Grid>
    </>
  );
};

export const ShareSlide = ({ data }: SlideProps) => {
  const t = useTranslations();
  const share = useShareImage({
    fileName: `itemdb-restock-review-${data.year}.png`,
    title: t('RestockReview.seo-title', { year: data.year }),
    text: t('RestockReview.share-text', { year: data.year }),
    trackData: { image: 'card' },
  });

  return (
    <>
      <Text
        className={displayFont.className}
        fontWeight={800}
        fontSize="28px"
        lineHeight="1.05"
        mt="4px"
      >
        {t('RestockReview.share-title', { year: data.year })}
      </Text>
      <SharePreview share={share}>
        <ShareCard data={data} innerRef={share.cardRef} />
      </SharePreview>
    </>
  );
};
