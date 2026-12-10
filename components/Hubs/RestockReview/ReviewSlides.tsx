'use client';

import { Box, Flex, Grid, Image, Text } from '@chakra-ui/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { getShopkeeperImage, restockShopInfo } from '@utils/utils';
import {
  RestockReviewData,
  RestockerType,
  ReviewItem,
  addDaysIso,
  getBestPercentile,
  getLongestStreak,
  getTypeRanking,
} from './mockData';
import { COLORS, SLIDE_THEMES, SlideTheme, displayFont, pixelFont } from './reviewTheme';

export type SlideProps = {
  data: RestockReviewData;
  theme: (typeof SLIDE_THEMES)[SlideTheme];
};

const shopName = (id: number) => restockShopInfo[String(id)]?.name ?? '';

/** Restock hours; anything under 1 h (down to 0 h of active time) reads "< 1". */
export const formatReviewHours = (format: ReturnType<typeof useFormatter>, hours: number) =>
  hours < 1 ? `< ${format.number(1)}` : format.number(hours);

// Neopets players write 984k, 1.5m and 2b, not "984 mil" or "1,5 mi" like Intl's compact notation
const COMPACT_UNITS: Record<'pt' | 'en', [number, string][]> = {
  pt: [
    [1e12, ' tri'],
    [1e9, ' bi'],
    [1e6, 'm'],
    [1e3, 'k'],
  ],
  en: [
    [1e12, 't'],
    [1e9, 'b'],
    [1e6, 'm'],
    [1e3, 'k'],
  ],
};

// review dates are calendar days, so format them in UTC to avoid shifting a day
export const useReviewFormat = () => {
  const format = useFormatter();
  const locale = useLocale();
  const units = COMPACT_UNITS[locale.startsWith('pt') ? 'pt' : 'en'];

  const compactWith = (value: number, maximumFractionDigits: number) => {
    const unit = units.find(([size]) => Math.abs(value) >= size);
    if (!unit) return format.number(value, { maximumFractionDigits: 0 });
    const scaled = value / unit[0];
    // 984k reads better than 984.2k; decimals only help below 100 (1.1m, 28.4 bi)
    const digits = Math.abs(scaled) >= 100 ? 0 : maximumFractionDigits;
    return `${format.number(scaled, { maximumFractionDigits: digits })}${unit[1]}`;
  };

  return {
    number: (value: number) => format.number(value),
    hours: (value: number) => formatReviewHours(format, value),
    percent: (value: number) => format.number(value / 100, { style: 'percent' }),
    seconds: (value: number) => `${format.number(value, { maximumFractionDigits: 1 })}s`,
    compact: (value: number) => compactWith(value, 1),
    compactInt: (value: number) => compactWith(value, 0),
    day: (iso: string) =>
      format.dateTime(new Date(`${iso}T12:00:00Z`), {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }),
    longDay: (iso: string) =>
      format.dateTime(new Date(`${iso}T12:00:00Z`), {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }),
  };
};

export const Eyebrow = ({ children, color }: { children: ReactNode; color: string }) => (
  <Text
    className={pixelFont.className}
    fontSize="13px"
    letterSpacing="0.06em"
    color={color}
    m={0}
    mt="24px"
  >
    {children}
  </Text>
);

export const Display = ({
  children,
  size,
  color,
  lineHeight = '1.05',
  letterSpacing = '-0.02em',
  textAlign,
  fit,
  singleLine,
}: {
  children: ReactNode;
  size: string;
  color?: string;
  lineHeight?: string;
  letterSpacing?: string;
  textAlign?: 'center';
  /** A single word never breaks: the font shrinks until it fits the width. */
  fit?: boolean;
  /** Same as `fit`, for any text: it stays on one line and shrinks to fit the width. */
  singleLine?: boolean;
}) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const [fitSize, setFitSize] = useState<string | null>(null);
  const shrinkToFit =
    singleLine || (fit && typeof children === 'string' && !/\s/.test(children.trim()));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!shrinkToFit || !el) return;

    // text width grows linearly with the font size, so one measurement is enough
    const update = () => {
      const base = parseFloat(size);
      const current = parseFloat(getComputedStyle(el).fontSize);
      const naturalWidth = (el.scrollWidth * base) / current;
      const ratio = el.clientWidth / naturalWidth;
      setFitSize(ratio < 1 ? `${Math.floor(base * ratio)}px` : null);
    };

    update();
    // the display font may still be loading on the first render
    document.fonts?.ready.then(update);
  }, [shrinkToFit, size, children]);

  return (
    <Text
      ref={ref}
      className={displayFont.className}
      fontWeight={800}
      fontSize={(shrinkToFit && fitSize) || size}
      lineHeight={lineHeight}
      letterSpacing={letterSpacing}
      color={color}
      textAlign={textAlign}
      whiteSpace={shrinkToFit ? 'nowrap' : undefined}
      minW={shrinkToFit ? 0 : undefined}
      m={0}
    >
      {children}
    </Text>
  );
};

export const StampImage = ({
  item,
  size,
  rotate = 0,
  grayscale,
}: {
  item: ReviewItem;
  size: number;
  rotate?: number;
  grayscale?: boolean;
}) => (
  <Image
    src={item.image}
    alt={item.name}
    w={`${size}px`}
    h={`${size}px`}
    bg={COLORS.cream}
    p="8px"
    border={`2px dashed ${COLORS.ink}`}
    transform={`rotate(${rotate}deg)`}
    filter={grayscale ? 'grayscale(1)' : undefined}
    opacity={grayscale ? 0.75 : 1}
    boxSizing="content-box"
  />
);

export const StatTile = ({ value, label }: { value: string; label: string }) => (
  <Flex direction="column" gap="4px" p="14px 12px" borderRadius="12px" bg={COLORS.panel}>
    {/* the line height is fixed so the labels stay aligned when a long number shrinks */}
    <Display size="26px" lineHeight="27px" singleLine>
      {value}
    </Display>
    <Text fontSize="12px" color={COLORS.muted}>
      {label}
    </Text>
  </Flex>
);

type StampSpot = { left: number; top: number; size: number; rotate: number };

/** Where the stamps go on the intro, by how many there are: not everyone bought 5 different items. */
const INTRO_STAMPS: Record<number, StampSpot[]> = {
  1: [{ left: 100, top: 45, size: 140, rotate: -5 }],
  2: [
    { left: 36, top: 36, size: 110, rotate: -7 },
    { left: 194, top: 78, size: 110, rotate: 5 },
  ],
  3: [
    { left: 22, top: 18, size: 90, rotate: -8 },
    { left: 228, top: 30, size: 90, rotate: 5 },
    { left: 126, top: 128, size: 90, rotate: -3 },
  ],
  4: [
    { left: 46, top: 18, size: 80, rotate: -8 },
    { left: 206, top: 6, size: 80, rotate: 5 },
    { left: 58, top: 138, size: 80, rotate: 6 },
    { left: 212, top: 134, size: 80, rotate: -6 },
  ],
  5: [
    { left: 18, top: 24, size: 80, rotate: -8 },
    { left: 140, top: 4, size: 80, rotate: 5 },
    { left: 252, top: 40, size: 72, rotate: -3 },
    { left: 70, top: 140, size: 72, rotate: 6 },
    { left: 200, top: 148, size: 72, rotate: -6 },
  ],
};

export const IntroSlide = ({ data }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const items = data.topBought.slice(0, 5);
  const spots = INTRO_STAMPS[items.length] ?? [];

  return (
    <>
      <Box position="relative" h="250px" mt="8px">
        {spots.map(({ left, top, size, rotate }, i) => (
          <Box key={items[i].name} position="absolute" left={`${left}px`} top={`${top}px`}>
            <StampImage item={items[i]} size={size} rotate={rotate} />
          </Box>
        ))}
      </Box>
      <Flex direction="column" gap="12px">
        <Display size="64px" lineHeight="0.95">
          {t('intro-title', { year: data.year })}
        </Display>
        <Text fontSize="16px" lineHeight="1.45">
          {t('intro-text', {
            username: data.username,
            start: f.longDay(data.periodStart),
            end: f.longDay(data.periodEnd),
          })}
        </Text>
      </Flex>
    </>
  );
};

export const HoursSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();

  // under a full day, "0 full days" says nothing: compare with the days that had a session
  const activeDays = data.daily.filter((value) => value > 0).length;
  const minutesPerDay = Math.round((data.hours * 60) / Math.max(1, activeDays));
  const hoursText =
    data.hours >= 24
      ? t('hours-text', { days: Math.floor(data.hours / 24) })
      : minutesPerDay < 1
        ? t('hours-text-per-day-under')
        : t('hours-text-per-day', { minutes: minutesPerDay });

  return (
    <>
      <Flex direction="column" gap="4px" mt="48px">
        <Text fontSize="18px" color={theme.muted}>
          {t('hours-before')}
        </Text>
        <Display size="120px" lineHeight="0.9" color={theme.accent} singleLine>
          {t('hours-value', { hours: f.hours(data.hours) })}
        </Display>
        <Text fontSize="18px" color={theme.muted}>
          {t('hours-after')}
        </Text>
      </Flex>
      <Text fontSize="15px" lineHeight="1.45">
        {hoursText}
      </Text>
      <Grid templateColumns="repeat(3, minmax(0, 1fr))" gap="8px" mt="8px">
        <StatTile value={f.number(data.sessions)} label={t('sessions', { count: data.sessions })} />
        <StatTile value={f.number(data.shops)} label={t('shops-visited', { count: data.shops })} />
        <StatTile
          value={f.number(data.refreshes)}
          label={t('refreshes', { count: data.refreshes })}
        />
      </Grid>
    </>
  );
};

export const ShopSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const [top, ...others] = data.topShops;
  const name = shopName(top.id);

  return (
    <>
      <Eyebrow color={theme.accent}>{t('shop-eyebrow')}</Eyebrow>
      <Box
        borderRadius="14px"
        overflow="hidden"
        border={`2px solid ${COLORS.lime}`}
        bg={COLORS.cream}
      >
        <Image
          src={getShopkeeperImage(top.id)}
          alt={t('shopkeeper-alt', { shop: name })}
          display="block"
          w="357px"
          h="119px"
        />
      </Box>
      <Display size="40px" lineHeight="1">
        {name}
      </Display>
      <Text fontSize="16px" lineHeight="1.45">
        {t.rich('shop-text', {
          hours: f.hours(top.hours),
          share: f.percent(data.topShopShare * 100),
          b: (chunk) => (
            <Text as="strong" color={theme.accent}>
              {chunk}
            </Text>
          ),
        })}
      </Text>
      <Flex direction="column" gap="8px" mt="4px">
        {others.map((shop, i) => (
          <Flex
            key={shop.id}
            justify="space-between"
            align="center"
            p="10px 14px"
            borderRadius="10px"
            bg={COLORS.panel}
            fontSize="14px"
          >
            <Text>
              <Text as="span" color={theme.muted} mr="8px">
                {t('rank', { rank: i + 2 })}
              </Text>
              {shopName(shop.id)}
            </Text>
            <Text fontWeight={700}>{t('hours-value', { hours: f.hours(shop.hours) })}</Text>
          </Flex>
        ))}
      </Flex>
    </>
  );
};

export const FavoriteSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const { item, count } = data.favorite;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('favorite-eyebrow')}</Eyebrow>
      <Flex justify="center" align="center" h="240px">
        <Flex
          justify="center"
          align="center"
          w="220px"
          h="220px"
          borderRadius="50%"
          bg={COLORS.lime}
        >
          <StampImage item={item} size={100} rotate={-4} />
        </Flex>
      </Flex>
      <Display size="34px" textAlign="center">
        {item.name}
      </Display>
      <Flex justify="center" align="baseline" gap="10px">
        <Display size="72px" lineHeight="1" color={theme.accent}>
          {count}
        </Display>
        <Text fontSize="20px" fontWeight={500}>
          {t('favorite-times', { count })}
        </Text>
      </Flex>
      <Text fontSize="15px" lineHeight="1.45" textAlign="center" color={theme.muted}>
        {t('favorite-text')}
      </Text>
    </>
  );
};

export const TopBoughtSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();

  return (
    <>
      <Eyebrow color={theme.accent}>{t('top-eyebrow')}</Eyebrow>
      <Display size="36px">{t('top-title')}</Display>
      <Flex direction="column" gap="8px">
        {data.topBought.map((item, i) => (
          <Flex
            key={item.name}
            align="center"
            gap="12px"
            p="8px 12px 8px 8px"
            borderRadius="12px"
            bg={COLORS.panel}
          >
            <Box w="22px" textAlign="center">
              <Display size="20px" color={theme.accent}>
                {i + 1}
              </Display>
            </Box>
            <Image
              src={item.image}
              alt={item.name}
              w="48px"
              h="48px"
              borderRadius="8px"
              bg={COLORS.cream}
              p="3px"
            />
            <Text flex="1" fontSize="14px" fontWeight={500} lineHeight="1.25">
              {item.name}
            </Text>
            <Text fontSize="14px" fontWeight={700} whiteSpace="nowrap">
              {f.number(item.price)} NP
            </Text>
          </Flex>
        ))}
      </Flex>
      <Text fontSize="13px" color={theme.muted}>
        {t.rich('top-note', {
          value: f.number(data.totalBoughtValue),
          b: (chunk) => (
            <Text as="strong" color={theme.fg}>
              {chunk}
            </Text>
          ),
        })}
      </Text>
    </>
  );
};

export const FastestSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useFormatter();
  // users without a trusted buy don't get this slide (getRestockSlides)
  if (!data.fastest) return null;
  const { item, shopId, seconds } = data.fastest;
  const formatSeconds = (value: number) => f.number(value, { maximumFractionDigits: 1 });

  return (
    <>
      <Eyebrow color={theme.accent}>{t('fastest-eyebrow')}</Eyebrow>
      <Flex align="baseline" gap="8px">
        <Text
          className={displayFont.className}
          fontWeight={800}
          fontSize="150px"
          lineHeight="0.85"
          letterSpacing="-0.05em"
        >
          {formatSeconds(seconds)}
        </Text>
        <Display size="48px">s</Display>
      </Flex>
      <Text fontSize="16px" lineHeight="1.45">
        {t.rich('fastest-text', { item: item.name, b: (chunk) => <strong>{chunk}</strong> })}
      </Text>
      <Flex
        direction="column"
        gap="10px"
        p="16px"
        borderRadius="14px"
        bg={COLORS.ink}
        color={COLORS.cream}
      >
        <Flex align="center" gap="12px">
          <Image
            src={item.image}
            alt={item.name}
            w="56px"
            h="56px"
            borderRadius="8px"
            bg={COLORS.cream}
            p="4px"
          />
          <Flex direction="column" gap="2px">
            <Text fontSize="15px" fontWeight={700}>
              {item.name}
            </Text>
            <Text fontSize="13px" color={COLORS.muted}>
              {shopName(shopId)} · {f.number(item.price)} NP
            </Text>
          </Flex>
        </Flex>
        <Flex align="center" gap="8px" fontSize="12px" color={COLORS.muted}>
          <Text>{t('fastest-appeared')}</Text>
          <Box flex="1" h="4px" borderRadius="2px" bg={COLORS.lime} />
          <Text>{t('fastest-bought')}</Text>
        </Flex>
      </Flex>
      {/* the average counts the clicks on lost items too, so it can be below the fastest buy */}
      {data.avgReactionSeconds >= seconds && (
        <Text fontSize="14px" color={theme.muted}>
          {t('fastest-avg', { seconds: formatSeconds(data.avgReactionSeconds) })}
        </Text>
      )}
    </>
  );
};

export const LossSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const item = data.biggestLoss;

  // nothing sold out on the user this year
  if (!item)
    return (
      <>
        <Eyebrow color={theme.accent}>{t('loss-eyebrow')}</Eyebrow>
        <Display size="36px">{t('loss-none-title')}</Display>
        <Flex direction="column" justify="center" align="center" h="200px">
          <Display size="140px" color={theme.accent}>
            0
          </Display>
          <Text
            className={pixelFont.className}
            fontSize="16px"
            letterSpacing="0.08em"
            color={theme.muted}
          >
            {t('loss-none-label')}
          </Text>
        </Flex>
        <Text fontSize="15px" lineHeight="1.45" textAlign="center" color="#E2DDD0">
          {t('loss-none-text')}
        </Text>
      </>
    );

  return (
    <>
      <Eyebrow color={theme.accent}>{t('loss-eyebrow')}</Eyebrow>
      <Display size="36px">{t('loss-title')}</Display>
      <Flex justify="center" align="center" h="200px" position="relative">
        <StampImage item={item} size={120} grayscale />
        <Text
          className={pixelFont.className}
          position="absolute"
          p="6px 14px"
          border={`3px solid ${theme.accent}`}
          borderRadius="6px"
          color={theme.accent}
          fontSize="22px"
          letterSpacing="0.08em"
          transform="rotate(-14deg)"
          bg="rgba(31, 20, 18, 0.85)"
        >
          {t('sold-out')}
        </Text>
      </Flex>
      <Flex direction="column" gap="2px" align="center">
        <Text fontSize="18px" fontWeight={700} textAlign="center">
          {item.name}
        </Text>
        {/* lost items without any itemdb price */}
        {!!item.price && (
          <Display size="32px" color={theme.accent}>
            {f.number(item.price)} NP
          </Display>
        )}
      </Flex>
      <Text fontSize="15px" lineHeight="1.45" textAlign="center" color="#E2DDD0">
        {t.rich('loss-text', {
          count: data.lostCount,
          value: f.number(data.lostValue),
          b: (chunk) => (
            <Text as="strong" color={theme.fg}>
              {chunk}
            </Text>
          ),
        })}
      </Text>
    </>
  );
};

/** Splits the daily levels into calendar months (weeks start on Sunday). */
const buildMonths = (data: RestockReviewData) => {
  const months: { key: string; date: string; cells: ({ level: number; day: number } | null)[] }[] =
    [];

  data.daily.forEach((level, i) => {
    const iso = addDaysIso(data.periodStart, i);
    const key = iso.slice(0, 7);
    let month = months.at(-1);

    if (!month || month.key !== key) {
      const offset = new Date(`${iso}T12:00:00Z`).getUTCDay();
      month = { key, date: iso, cells: Array(offset).fill(null) };
      months.push(month);
    }

    month.cells.push({ level, day: i });
  });

  return months;
};

export const HeatmapSlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const format = useFormatter();
  const months = buildMonths(data);
  const streak = getLongestStreak(data.daily);
  // no day with a profit: no highlighted day and no best day tile
  const bestIndex = data.bestDay
    ? Math.round((Date.parse(data.bestDay.date) - Date.parse(data.periodStart)) / 86400000)
    : -1;
  const active = data.daily.filter(Boolean).length;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('heatmap-eyebrow')}</Eyebrow>
      <Display size="32px">{t('heatmap-title', { active, total: data.daily.length })}</Display>
      <Grid templateColumns="repeat(4, minmax(0, 1fr))" gap="12px 14px">
        {months.map((month) => (
          <Flex key={month.key} direction="column" gap="4px">
            <Text fontSize="11px" color={theme.muted}>
              {format.dateTime(new Date(`${month.date}T12:00:00Z`), {
                month: 'short',
                timeZone: 'UTC',
              })}
            </Text>
            <Grid templateColumns="repeat(7, 9px)" gap="2px">
              {month.cells.map((cell, i) =>
                cell ? (
                  <Box
                    key={i}
                    w="9px"
                    h="9px"
                    borderRadius="2px"
                    bg={COLORS.heat[cell.level]}
                    boxShadow={cell.day === bestIndex ? `0 0 0 2px ${COLORS.cream}` : undefined}
                  />
                ) : (
                  <Box key={i} w="9px" h="9px" />
                )
              )}
            </Grid>
          </Flex>
        ))}
      </Grid>
      <Flex align="center" gap="4px" fontSize="11px" color={theme.muted}>
        <Text>{t('less')}</Text>
        {COLORS.heat.map((color) => (
          <Box key={color} w="9px" h="9px" borderRadius="2px" bg={color} />
        ))}
        <Text>{t('more')}</Text>
      </Flex>
      <Grid templateColumns={data.bestDay ? 'repeat(2, minmax(0, 1fr))' : '1fr'} gap="8px">
        <Flex direction="column" gap="4px" p="12px" borderRadius="12px" bg={COLORS.panel}>
          <Text fontSize="12px" color={theme.muted}>
            {t('streak-label')}
          </Text>
          <Display size="24px">{t('streak-value', { days: streak.length })}</Display>
          <Text fontSize="12px" color={theme.muted}>
            {streak.length > 1
              ? t('date-range', {
                  start: f.day(addDaysIso(data.periodStart, streak.start)),
                  end: f.day(addDaysIso(data.periodStart, streak.end)),
                })
              : f.day(addDaysIso(data.periodStart, streak.start))}
          </Text>
        </Flex>
        {data.bestDay && (
          <Flex direction="column" gap="4px" p="12px" borderRadius="12px" bg={COLORS.panel}>
            <Text fontSize="12px" color={theme.muted}>
              {t('best-day-label')}
            </Text>
            <Display size="24px">{f.longDay(data.bestDay.date)}</Display>
            <Text fontSize="12px" color={theme.muted}>
              {t('best-day-text', { value: f.number(data.bestDay.value) })}
            </Text>
          </Flex>
        )}
      </Grid>
    </>
  );
};

const PercentileBar = ({
  label,
  value,
  pct,
  color,
}: {
  label: string;
  value: string;
  pct: number;
  color: string;
}) => (
  <Flex direction="column" gap="6px">
    <Flex justify="space-between" fontSize="14px">
      <Text>{label}</Text>
      <Text fontWeight={700}>{value}</Text>
    </Flex>
    <Box h="10px" borderRadius="5px" bg={COLORS.panel}>
      <Box w={`${pct}%`} h="10px" borderRadius="5px" bg={color} />
    </Box>
  </Flex>
);

export const CommunitySlide = ({ data, theme }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const { reaction, hours, shops } = data.percentiles;
  // leads with the metric where the user did best; below the median, no big number
  const best = getBestPercentile(data.percentiles);

  return (
    <>
      <Eyebrow color={theme.accent}>{t('community-eyebrow')}</Eyebrow>
      <Flex direction="column" gap="6px">
        {best && (
          <Display size="120px" lineHeight="0.9" color={theme.accent}>
            {f.percent(best.pct)}
          </Display>
        )}
        <Text fontSize="17px" lineHeight="1.4">
          {best
            ? t(`community-text-${best.metric}`, { pct: f.percent(best.pct), year: data.year })
            : t('community-text-neutral', {
                count: f.number(data.communitySize),
                year: data.year,
              })}
        </Text>
      </Flex>
      <Flex direction="column" gap="16px" mt="12px">
        <PercentileBar
          label={t('reaction-label')}
          value={t('faster-than', { pct: f.percent(reaction) })}
          pct={reaction}
          color={COLORS.lime}
        />
        <PercentileBar
          label={t('hours-label')}
          value={t('more-than', { pct: f.percent(hours) })}
          pct={hours}
          color={COLORS.heat[3]}
        />
        <PercentileBar
          label={t('shops-label')}
          value={t('more-than', { pct: f.percent(shops) })}
          pct={shops}
          color={COLORS.heat[3]}
        />
      </Flex>
      <Text fontSize="13px" color={theme.muted}>
        {t('community-note', {
          count: f.number(data.communitySize),
          start: f.longDay(data.periodStart),
          end: f.longDay(data.periodEnd),
        })}
      </Text>
    </>
  );
};

/**
 * Featured image of a type result. It fills the content width (361px on the slide, 963px in the
 * 1080x1920 story) and has a fixed height per chapter, so the slide never shrinks to fit.
 * `cover` fills the slot, cropped around `position`; `contain` shows the whole image over a
 * blurred copy of itself (wide shopkeepers, 450x150, and small item images).
 */
export type TypeHero = { src: string; alt: string; fit: 'cover' | 'contain'; position?: string };

/**
 * Restock: 549px of content - 8 (margin) - 32 (gaps) - 217 (scores, 6 types) - 84 (text, 4
 * lines; the longest one today has 3) = 208.
 */
export const RESTOCK_HERO_HEIGHT = 208;

export const HeroImage = ({ hero }: { hero: TypeHero }) => {
  if (hero.fit === 'cover')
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

  return (
    <>
      <Image
        src={hero.src}
        alt=""
        position="absolute"
        inset="-24px"
        w="calc(100% + 48px)"
        h="calc(100% + 48px)"
        objectFit="cover"
        filter="blur(14px) brightness(0.6)"
      />
      {/* the bottom of the slot is under the type name */}
      <Image
        src={hero.src}
        alt={hero.alt}
        position="absolute"
        top="12px"
        left="0"
        w="100%"
        h="calc(100% - 86px)"
        objectFit="contain"
      />
    </>
  );
};

export type TypeScore = { name: string; value: number; label: string };

/**
 * Result slide of a type (both chapters): the type image with the name over it, the content, and
 * the score of every type with the result first.
 */
export const TypeResult = ({
  hero,
  eyebrow,
  typeName,
  scoresTitle,
  scores,
  heroHeight,
  children,
}: {
  hero: TypeHero;
  heroHeight: number;
  eyebrow: string;
  typeName: string;
  scoresTitle: string;
  /** The first one is the result; `value` is 0-100. */
  scores: TypeScore[];
  children: ReactNode;
}) => (
  <>
    <Box
      position="relative"
      flexShrink={0}
      h={`${heroHeight}px`}
      mt="8px"
      borderRadius="16px"
      overflow="hidden"
      bg={COLORS.ink}
    >
      <HeroImage hero={hero} />
      <Box
        position="absolute"
        inset="0"
        background="linear-gradient(180deg, rgba(15, 31, 24, 0) 15%, rgba(15, 31, 24, 0.75) 55%, rgba(15, 31, 24, 0.97) 100%)"
      />
      <Flex position="absolute" left="14px" right="14px" bottom="12px" direction="column" gap="2px">
        <Text
          className={pixelFont.className}
          fontSize="11px"
          letterSpacing="0.06em"
          color={COLORS.lime}
        >
          {eyebrow}
        </Text>
        <Display size="48px" lineHeight="0.95" color={COLORS.cream} fit>
          {typeName}
        </Display>
      </Flex>
    </Box>
    {children}
    {/* pinned to the bottom so it doesn't move between types */}
    <Flex
      direction="column"
      gap="9px"
      p="14px"
      mt="auto"
      flexShrink={0}
      borderRadius="14px"
      bg={COLORS.ink}
    >
      <Text fontSize="12px" color={COLORS.muted}>
        {scoresTitle}
      </Text>
      {scores.map((score, i) => (
        <Grid key={score.name} templateColumns="128px 1fr 40px" alignItems="center" gap="8px">
          <Text
            fontSize="13px"
            fontWeight={i === 0 ? 800 : 500}
            color={i === 0 ? COLORS.lime : COLORS.cream}
            truncate
          >
            {score.name}
          </Text>
          <Box h="10px" borderRadius="5px" bg="rgba(243, 240, 230, 0.12)" overflow="hidden">
            <Box
              h="100%"
              w={`${Math.max(score.value, 3)}%`}
              borderRadius="5px"
              bg={i === 0 ? COLORS.lime : COLORS.heat[2]}
            />
          </Box>
          <Text
            fontSize="12px"
            fontWeight={700}
            textAlign="right"
            color={i === 0 ? COLORS.lime : COLORS.muted}
          >
            {score.label}
          </Text>
        </Grid>
      ))}
    </Flex>
  </>
);

/**
 * Art for the type image of each restocker type. A type without art uses its item (or the
 * shopkeeper of the top shop) as a `contain` image.
 */
export const RESTOCKER_TYPE_ART: Partial<Record<RestockerType, TypeHero>> = {
  bighits: {
    src: 'https://images.neopets.com/caption/caption_1154.jpg',
    alt: 'Neopet with a monocle and a top hat in a hot air balloon full of NP bags',
    fit: 'cover',
    position: 'center 60%',
  },
  honest: {
    src: 'https://images.neopets.com/caption/caption_1324.gif',
    alt: 'Neopet carrying groceries at a market stall',
    fit: 'cover',
    position: 'center 45%',
  },
  sniper: {
    src: 'https://images.neopets.com/caption/caption_1442.gif',
    alt: 'Neopets racing across the ice',
    fit: 'cover',
    position: 'center 40%',
  },
  marathoner: {
    src: 'https://images.neopets.com/caption/caption_981.gif',
    alt: 'Neopet jumping in a sack race',
    fit: 'cover',
    position: 'center 20%',
  },
  explorer: {
    src: 'https://images.neopets.com/images/beta/beta-exit.jpg',
    alt: 'Explorer Neopet climbing down a rope into a cave',
    fit: 'cover',
  },
};

type TypeContent = {
  text: string;
  /** Item shown in the picture; without it the slide shows the shopkeeper of the top shop. */
  item?: ReviewItem;
};

export const useTypeContent = (data: RestockReviewData): TypeContent => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();
  const shop = shopName(data.topShops[0].id);

  switch (data.type) {
    case 'bighits':
      return {
        text: t('type-bighits-text', { share: f.percent(data.bigHitShare * 100) }),
        item: data.topBought[0],
      };
    case 'honest':
      return {
        text: t('type-honest-text', { share: f.percent(data.smallProfitShare * 100) }),
        item: data.favorite.item,
      };
    case 'sniper':
      return {
        text: t('type-sniper-text', {
          seconds: f.number(data.avgReactionSeconds),
          pct: f.percent(data.percentiles.reaction),
        }),
        item: data.fastest?.item,
      };
    case 'marathoner':
      return {
        text: t('type-marathoner-text', {
          minutes: f.number(data.avgSessionMinutes),
          sessions: f.number(data.sessions),
        }),
      };
    case 'explorer':
      return {
        text: t('type-explorer-text', {
          shops: data.shops,
          pct: f.percent(data.percentiles.shops),
        }),
      };
    case 'loyal':
      return {
        text: t('type-loyal-text', { share: f.percent(data.topShopShare * 100), shop }),
      };
  }
};

/** The type art, or the type item (or the shopkeeper of the top shop) when there's none. */
export const useRestockTypeHero = (data: RestockReviewData): TypeHero => {
  const t = useTranslations('RestockReview');
  const content = useTypeContent(data);
  const shop = shopName(data.topShops[0].id);

  return (
    RESTOCKER_TYPE_ART[data.type] ??
    (content.item
      ? { src: content.item.image, alt: content.item.name, fit: 'contain' }
      : {
          src: getShopkeeperImage(data.topShops[0].id),
          alt: t('shopkeeper-alt', { shop }),
          fit: 'contain',
        })
  );
};

/**
 * Community percentile of every scored type, the user's type first. Types without a score (Big
 * Hits and Honest Work need 20 priced buys) are left out.
 */
export const useRestockTypeScores = (data: RestockReviewData): TypeScore[] => {
  const t = useTranslations('RestockReview');
  const f = useReviewFormat();

  return getTypeRanking(data).map(([type, value]) => ({
    name: t(`type-${type}`),
    value,
    label: f.percent(value),
  }));
};

export const TypeSlide = ({ data }: SlideProps) => {
  const t = useTranslations('RestockReview');
  const content = useTypeContent(data);
  const hero = useRestockTypeHero(data);
  const scores = useRestockTypeScores(data);

  return (
    <TypeResult
      hero={hero}
      eyebrow={t('type-eyebrow')}
      typeName={t(`type-${data.type}`)}
      scoresTitle={t('type-scores-title')}
      scores={scores}
      heroHeight={RESTOCK_HERO_HEIGHT}
    >
      <Text fontSize="15px" lineHeight="1.4">
        {content.text}
      </Text>
    </TypeResult>
  );
};
