'use client';

import { Box, Button, Flex, Grid, Image, Text } from '@chakra-ui/react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { ComponentType, ReactNode, Ref, useMemo, useRef, useState } from 'react';
import { ReviewTrackContext, reviewTracker } from '@components/Hubs/RestockReview/reviewAnalytics';
import {
  GENERAL_REVIEW,
  GeneralReviewData,
  NEOPIAN_TYPES,
  NeopianType,
  PERSONALITY_QUESTIONS,
  PersonalityAnswers,
  QuestionId,
  TRIVIA_ORDER,
  TriviaId,
  TriviaOption,
  getNeopianType,
} from './generalData';
import type { ReviewItem } from '@components/Hubs/RestockReview/mockData';
import {
  ShareFooter,
  ShareHeader,
  SharePreview,
  TypeTradingCard,
  useShareImage,
} from './ReviewShare';
import {
  Display,
  Eyebrow,
  StampImage,
  StatTile,
  TypeHero,
  TypeResult,
  useReviewFormat,
} from './ReviewSlides';
import { COLORS, SlideTheme, SlideThemeColors, displayFont, pixelFont } from './reviewTheme';
import { Story, StoriesPlayer } from './StoriesPlayer';

type GeneralSlideProps = {
  data: GeneralReviewData;
  theme: SlideThemeColors;
};

type Answers = {
  personality: PersonalityAnswers;
  trivia: Partial<Record<TriviaId, number>>;
};

const NO_ANSWERS: Answers = { personality: {}, trivia: {} };

const LOGO = '/logo_icon.svg';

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

export const useGeneralFormat = () => {
  const format = useFormatter();
  const locale = useLocale();
  const base = useReviewFormat();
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
    ...base,
    compact: (value: number) => compactWith(value, 1),
    compactInt: (value: number) => compactWith(value, 0),
    signedPercent: (value: number) =>
      format.number(value / 100, {
        style: 'percent',
        maximumFractionDigits: 0,
        signDisplay: 'exceptZero',
      }),
  };
};

const Bold = ({ children, color }: { children: ReactNode; color?: string }) => (
  <Text as="strong" color={color}>
    {children}
  </Text>
);

const ItemThumb = ({ src, alt, size = 40 }: { src: string; alt: string; size?: number }) => (
  <Image
    src={src}
    alt={alt}
    w={`${size}px`}
    h={`${size}px`}
    flexShrink={0}
    borderRadius="8px"
    bg={COLORS.cream}
    p="3px"
  />
);

/** Ranked list with rank, image, name and, when `label` is given, a value label. */
const RankList = <T extends { item: ReviewItem }>({
  items,
  theme,
  label,
  rowBg,
}: {
  items: T[];
  theme: SlideThemeColors;
  label?: (row: T) => string;
  rowBg: string;
}) => (
  <Flex direction="column" gap="7px">
    {items.map((row, i) => (
      <Flex
        key={row.item.name}
        align="center"
        gap="10px"
        p="6px 12px 6px 6px"
        borderRadius="12px"
        bg={rowBg}
      >
        <Box w="20px" textAlign="center">
          <Display size="18px" color={theme.accent}>
            {i + 1}
          </Display>
        </Box>
        <ItemThumb src={row.item.image} alt={row.item.name} />
        <Text flex="1" fontSize="13px" fontWeight={500} lineHeight="1.2" lineClamp={2}>
          {row.item.name}
        </Text>
        {label && (
          <Text fontSize="12px" fontWeight={700} whiteSpace="nowrap">
            {label(row)}
          </Text>
        )}
      </Flex>
    ))}
  </Flex>
);

const lightRow = 'rgba(15, 31, 24, 0.08)';

export const GeneralIntroSlide = ({ data }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const [a, b, c, d, e] = data.introItems;

  return (
    <>
      <Box position="relative" h="250px" mt="8px">
        <Box position="absolute" left="18px" top="24px">
          <StampImage item={a} size={80} rotate={-8} />
        </Box>
        <Box position="absolute" left="140px" top="4px">
          <StampImage item={b} size={80} rotate={5} />
        </Box>
        <Box position="absolute" left="252px" top="40px">
          <StampImage item={c} size={72} rotate={-3} />
        </Box>
        <Box position="absolute" left="70px" top="140px">
          <StampImage item={d} size={72} rotate={6} />
        </Box>
        <Box position="absolute" left="200px" top="148px">
          <StampImage item={e} size={72} rotate={-6} />
        </Box>
      </Box>
      <Flex direction="column" gap="12px">
        <Display size="64px" lineHeight="0.95">
          {t('intro-title', { year: data.year })}
        </Display>
        <Text fontSize="16px" lineHeight="1.45">
          {t('intro-text', { date: f.longDay(data.dataUntil) })}
        </Text>
      </Flex>
    </>
  );
};

export const GeneralNumbersSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { totals } = data;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('numbers-eyebrow')}</Eyebrow>
      <Display size="44px">{t('numbers-title')}</Display>
      <Grid templateColumns="repeat(2, minmax(0, 1fr))" gap="8px">
        <StatTile value={f.compact(totals.priceUpdates)} label={t('stat-price-updates')} />
        <StatTile value={f.compact(totals.auctionsSeen)} label={t('stat-auctions')} />
        <StatTile value={f.compact(totals.trades)} label={t('stat-trades')} />
        <StatTile value={f.compact(totals.searches)} label={t('stat-searches')} />
        <StatTile value={f.compact(totals.openings)} label={t('stat-openings')} />
        <StatTile value={f.compact(totals.listItems)} label={t('stat-list-items')} />
      </Grid>
      <Text fontSize="15px" lineHeight="1.45">
        {t.rich('numbers-note', {
          count: f.number(totals.newAccounts),
          b: (chunk) => <Bold color={theme.accent}>{chunk}</Bold>,
        })}
      </Text>
    </>
  );
};

// the view counts stay private: the rankings only show the order
const toRows = (items: ReviewItem[]) => items.map((item) => ({ item }));

export const GeneralViewedSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();

  return (
    <>
      <Eyebrow color={theme.accent}>{t('viewed-eyebrow')}</Eyebrow>
      <Display size="34px">{t('viewed-title')}</Display>
      <RankList items={toRows(data.mostViewed)} theme={theme} rowBg={COLORS.panel} />
      <Text fontSize="13px" color={theme.muted}>
        {t('viewed-note', { date: f.longDay(data.viewsSince) })}
      </Text>
    </>
  );
};

export const GeneralOpenablesSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();

  return (
    <>
      <Eyebrow color={theme.accent}>{t('openables-eyebrow')}</Eyebrow>
      <Display size="34px">{t('openables-title')}</Display>
      <RankList
        items={data.openables}
        theme={theme}
        rowBg={lightRow}
        label={(row) => t('openables-value', { count: f.number(row.value) })}
      />
      <Text fontSize="13px" color={theme.muted}>
        {t.rich('openables-note', {
          count: f.number(data.totals.openings),
          b: (chunk) => <Bold color={theme.fg}>{chunk}</Bold>,
        })}
      </Text>
    </>
  );
};

export const GeneralNcSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();

  return (
    <>
      <Eyebrow color={theme.accent}>{t('nc-eyebrow')}</Eyebrow>
      <Display size="34px">{t('nc-title')}</Display>
      <RankList
        items={data.ncTraded}
        theme={theme}
        rowBg={COLORS.panel}
        label={(row) => t('nc-value', { count: f.number(row.value) })}
      />
      <Text fontSize="13px" color={theme.muted}>
        {t('nc-note', { year: data.year })}
      </Text>
    </>
  );
};

export const GeneralAuctionsSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { auctions } = data;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('auctions-eyebrow')}</Eyebrow>
      <Box whiteSpace="nowrap">
        <Display size="64px" lineHeight="0.95" color={theme.accent}>
          {f.compact(auctions.np)} NP
        </Display>
      </Box>
      <Text fontSize="15px" lineHeight="1.45">
        {t.rich('auctions-text', {
          sold: f.number(auctions.sold),
          items: f.number(auctions.items),
          b: (chunk) => <Bold color={theme.accent}>{chunk}</Bold>,
        })}
      </Text>
      <RankList
        items={auctions.top}
        theme={theme}
        rowBg={COLORS.panel}
        label={(row) => `${f.compact(row.value)} NP`}
      />
      <Flex direction="column" gap="8px" p="12px" borderRadius="12px" bg={COLORS.panel}>
        <Text fontSize="13px" lineHeight="1.4">
          {t.rich('auctions-capped', {
            count: auctions.cappedCount,
            value: f.number(2147483647),
            b: (chunk) => <Bold color={theme.accent}>{chunk}</Bold>,
          })}
        </Text>
        <Flex gap="6px">
          {auctions.capped.map((item) => (
            <ItemThumb key={item.name} src={item.image} alt={item.name} size={36} />
          ))}
        </Flex>
      </Flex>
    </>
  );
};

// bars stop growing past this %; the label still shows the real value
const SCALE_MAX = 75;
const cappedChange = (value: number) => Math.min(Math.abs(value), SCALE_MAX);

/**
 * One scale for both sides: the zero line sits where the biggest drop ends, so the biggest rise
 * fills the rest of the row and no bar leaves the slide.
 */
const getInflationScale = (rows: GeneralReviewData['inflation']) => {
  const values = rows.flatMap((row) => [row.typical, row.expensive]);
  const maxDrop = Math.max(0, ...values.filter((v) => v < 0).map(cappedChange));
  const maxRise = Math.max(0, ...values.filter((v) => v > 0).map(cappedChange));
  const range = maxDrop + maxRise || 1;
  return { zeroAt: (maxDrop / range) * 100, range };
};

type InflationScale = ReturnType<typeof getInflationScale>;

const InflationBar = ({
  value,
  color,
  height,
  scale,
}: {
  value: number;
  color: string;
  height: string;
  scale: InflationScale;
}) => {
  const { zeroAt, range } = scale;
  const width = (cappedChange(value) / range) * 100;

  return (
    <Box position="relative" h={height}>
      <Box
        position="absolute"
        top={0}
        h={height}
        borderRadius="3px"
        bg={color}
        left={value < 0 ? `${zeroAt - width}%` : `${zeroAt}%`}
        w={`${Math.max(width, 0.8)}%`}
      />
    </Box>
  );
};

export const GeneralInflationSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const scale = getInflationScale(data.inflation);

  return (
    <>
      <Eyebrow color={theme.accent}>{t('inflation-eyebrow', { year: data.year })}</Eyebrow>
      <Display size="34px">{t('inflation-title')}</Display>
      <Flex gap="14px" fontSize="11px" color={theme.muted}>
        <Flex align="center" gap="6px">
          <Box w="12px" h="8px" borderRadius="2px" bg={theme.accent} />
          {t('inflation-typical')}
        </Flex>
        <Flex align="center" gap="6px">
          <Box w="12px" h="5px" borderRadius="2px" bg={COLORS.coral} />
          {t('inflation-expensive')}
        </Flex>
      </Flex>
      <Flex direction="column" gap="14px" position="relative">
        <Box
          position="absolute"
          top="-4px"
          bottom="-4px"
          left={`${scale.zeroAt}%`}
          w="1px"
          bg={theme.track}
        />
        {data.inflation.map((row) => (
          <Flex key={row.category} direction="column" gap="4px">
            <Flex justify="space-between" fontSize="13px">
              <Text fontWeight={500}>{t(`category-${row.category}`)}</Text>
              <Text>
                <Text as="span" fontWeight={700}>
                  {f.signedPercent(row.typical)}
                </Text>
                <Text as="span" color={COLORS.coral} ml="8px">
                  {f.signedPercent(row.expensive)}
                </Text>
              </Text>
            </Flex>
            <InflationBar value={row.typical} color={theme.accent} height="8px" scale={scale} />
            <InflationBar value={row.expensive} color={COLORS.coral} height="5px" scale={scale} />
          </Flex>
        ))}
      </Flex>
      <Text fontSize="12px" color={theme.muted} lineHeight="1.4">
        {t('inflation-note', { date: f.day(data.finalCutoff) })}
      </Text>
    </>
  );
};

export const GeneralFrontierSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { frontier } = data;
  const sides = [
    { key: 'buyable', count: frontier.toBuyable, examples: frontier.buyableExamples },
    { key: 'unbuyable', count: frontier.toUnbuyable, examples: frontier.unbuyableExamples },
  ] as const;

  return (
    <>
      <Eyebrow color={theme.fg}>{t('frontier-eyebrow')}</Eyebrow>
      <Display size="34px">{t('frontier-title')}</Display>
      <Grid templateColumns="1fr 1fr" gap="8px">
        {sides.map((side) => (
          <Flex
            key={side.key}
            direction="column"
            gap="2px"
            p="12px"
            borderRadius="12px"
            bg={COLORS.ink}
            color={COLORS.cream}
          >
            <Display size="40px" lineHeight="1">
              {f.number(side.count)}
            </Display>
            <Text fontSize="13px" fontWeight={500}>
              {t(`frontier-to-${side.key}`, { limit: f.compact(1_000_000) })}
            </Text>
          </Flex>
        ))}
      </Grid>
      <Flex direction="column" gap="7px">
        {sides.flatMap((side) =>
          side.examples.map(({ item, start, end }) => (
            <Flex
              key={item.name}
              align="center"
              gap="10px"
              p="6px 12px 6px 6px"
              borderRadius="12px"
              bg="rgba(15, 31, 24, 0.1)"
            >
              <ItemThumb src={item.image} alt={item.name} size={36} />
              <Flex direction="column" flex="1" gap="2px" minW={0}>
                <Text fontSize="13px" fontWeight={700} lineHeight="1.2" lineClamp={1}>
                  {item.name}
                </Text>
                <Text fontSize="12px">
                  {f.compact(start)} → {f.compact(end)} NP
                </Text>
              </Flex>
              <Text fontSize="16px" fontWeight={700}>
                {end > start ? '↑' : '↓'}
              </Text>
            </Flex>
          ))
        )}
      </Flex>
      <Text fontSize="11px" lineHeight="1.4" opacity={0.75}>
        {t('frontier-note', {
          low: f.compact(frontier.low),
          high: f.compact(frontier.high),
        })}
      </Text>
    </>
  );
};

export const GeneralStampAlbumSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const album = data.stampAlbum;
  const pct = f.percent(Math.round((1 - album.end / album.start) * 100));

  return (
    <>
      <Eyebrow color={theme.accent}>{t('album-eyebrow')}</Eyebrow>
      <Box whiteSpace="nowrap">
        <Display size="110px" lineHeight="0.85">
          −{pct}
        </Display>
      </Box>
      <Display size="28px">{t('album-title', { pct, count: f.number(album.items) })}</Display>
      <Grid templateColumns="repeat(2, minmax(0, 1fr))" gap="8px">
        {[
          { label: t('album-from'), value: album.start },
          { label: t('album-to'), value: album.end },
        ].map((stat) => (
          <Flex
            key={stat.label}
            direction="column"
            gap="4px"
            p="12px"
            borderRadius="12px"
            bg={COLORS.ink}
            color={COLORS.cream}
          >
            <Text fontSize="12px" color={COLORS.muted}>
              {stat.label}
            </Text>
            <Display size="24px">{f.compact(stat.value)} NP</Display>
          </Flex>
        ))}
      </Grid>
      <Flex align="center" gap="10px" p="10px 12px" borderRadius="12px" bg="rgba(15, 31, 24, 0.1)">
        <ItemThumb src={album.unpricedExample.image} alt={album.unpricedExample.name} size={44} />
        <Text fontSize="13px" lineHeight="1.4">
          {t.rich('album-unpriced', {
            count: album.unpriced,
            item: album.unpricedExample.name,
            value: f.compact(album.unpricedExampleAuction),
            b: (chunk) => <strong>{chunk}</strong>,
          })}
        </Text>
      </Flex>
      <Text fontSize="11px" color={theme.muted} lineHeight="1.4">
        {t('album-note', { count: f.number(album.priced) })}
      </Text>
    </>
  );
};

export const GeneralQuestLogSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { questLog } = data;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('questlog-eyebrow')}</Eyebrow>
      <Box whiteSpace="nowrap">
        <Display size="110px" lineHeight="0.85" color={theme.accent}>
          {f.signedPercent(questLog.medianChange)}
        </Display>
      </Box>
      <Text fontSize="16px" lineHeight="1.45">
        {t.rich('questlog-text', {
          b: (chunk) => <Bold color={theme.accent}>{chunk}</Bold>,
        })}
      </Text>
      <Flex direction="column" gap="8px">
        {questLog.examples.map(({ item, start, end }) => (
          <Flex
            key={item.name}
            align="center"
            gap="10px"
            p="8px 12px 8px 8px"
            borderRadius="12px"
            bg="rgba(243, 240, 230, 0.08)"
          >
            <ItemThumb src={item.image} alt={item.name} size={40} />
            <Flex direction="column" flex="1" gap="2px">
              <Text fontSize="13px" fontWeight={700} lineHeight="1.2">
                {item.name}
              </Text>
              <Text fontSize="12px" color={theme.muted}>
                {t('questlog-before-after', { start: f.compact(start), end: f.compact(end) })}
              </Text>
            </Flex>
          </Flex>
        ))}
      </Flex>
      <Text fontSize="12px" color={theme.muted} lineHeight="1.4">
        {t('questlog-note', {
          entries: f.number(questLog.entries),
          pools: questLog.pools,
          year: data.year,
          count: questLog.notDropped,
        })}
      </Text>
    </>
  );
};

// validated on the cream slide (dataviz validator: CVD, contrast and lightness pass)
const BOOK_LINES = { under1m: '#4E8F5E', under100k: '#D9572B' } as const;
const CHART_W = 357;
const CHART_H = 124;
const CHART_LEFT = 34;
const CHART_RIGHT = 4;
// room above the highest peak for its label
const CHART_TOP = 18;
const CHART_BOTTOM = 18;

type BookLine = keyof typeof BOOK_LINES;

/** Value lines of the chart, picked for the final data (Oct 1 to Dec 6). */
const BOOK_CHART_TICKS = [30_000_000, 300_000_000, 600_000_000];

/**
 * Cost of the cheap Book Award books, day by day. The scale hugs the data (it doesn't start at
 * 0), with value lines at BOOK_CHART_TICKS and labels on the day of the update and each peak.
 */
const BookCollectionChart = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { points } = data.bookRush.collection;
  const { updateDate } = data.bookRush;
  const keys: BookLine[] = ['under1m', 'under100k'];

  const values = points.flatMap((point) => keys.map((key) => point[key]));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const bottom = Math.min(min, BOOK_CHART_TICKS[0]);
  const lo = bottom - (max - bottom) * 0.04;
  const span = Math.max(max, BOOK_CHART_TICKS.at(-1)!) - lo || 1;
  const plotW = CHART_W - CHART_LEFT - CHART_RIGHT;
  const plotH = CHART_H - CHART_TOP - CHART_BOTTOM;
  const x = (i: number) => CHART_LEFT + (i / Math.max(points.length - 1, 1)) * plotW;
  const y = (value: number) => CHART_TOP + plotH - ((value - lo) / span) * plotH;
  const path = (key: BookLine) =>
    points
      .map((point, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(point[key]).toFixed(1)}`)
      .join('');
  const updateIndex = points.findIndex((point) => point.date >= updateDate);
  const peakIndex = (key: BookLine) =>
    points.reduce((best, point, i) => (point[key] > points[best][key] ? i : best), 0);
  const last = points.length - 1;
  const xLabels = [0, updateIndex, last].filter((i) => i >= 0);

  // the update-day labels sit left of the dashed line, the peaks above their point
  const tips = keys.flatMap((key) => {
    const peak = peakIndex(key);
    const near = (i: number): 'start' | 'middle' | 'end' =>
      i > last * 0.85 ? 'end' : i < last * 0.15 ? 'start' : 'middle';
    return [
      ...(updateIndex >= 0 ? [{ key, i: updateIndex, dx: -6, anchor: 'end' as const }] : []),
      { key, i: peak, dx: 0, anchor: near(peak) },
    ];
  });

  return (
    <Flex direction="column" gap="6px">
      <Text fontSize="13px" fontWeight={700}>
        {t('books-chart-title')}
      </Text>
      <Flex gap="12px" fontSize="11px" color={theme.muted}>
        {(['under100k', 'under1m'] as const).map((key) => (
          <Flex key={key} align="center" gap="6px">
            <Box w="12px" h="3px" borderRadius="2px" bg={BOOK_LINES[key]} />
            {t(`books-chart-${key}`)}
          </Flex>
        ))}
      </Flex>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        width="100%"
        role="img"
        aria-label={t('books-chart-title')}
        style={{ display: 'block', overflow: 'visible' }}
      >
        {BOOK_CHART_TICKS.map((tick) => (
          <g key={tick}>
            <line
              x1={CHART_LEFT}
              x2={CHART_W - CHART_RIGHT}
              y1={y(tick)}
              y2={y(tick)}
              stroke={theme.track}
              strokeWidth={1}
            />
            <text
              x={CHART_LEFT - 5}
              y={y(tick) + 3}
              textAnchor="end"
              style={{ fontSize: 10 }}
              fill={theme.muted}
            >
              {f.compactInt(tick)}
            </text>
          </g>
        ))}
        {updateIndex >= 0 && (
          <line
            x1={x(updateIndex)}
            x2={x(updateIndex)}
            y1={4}
            y2={CHART_TOP + plotH}
            stroke={theme.fg}
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.5}
          />
        )}
        {keys.map((key) => (
          <path
            key={key}
            d={path(key)}
            fill="none"
            stroke={BOOK_LINES[key]}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {tips.map(({ key, i, dx, anchor }) => (
          <g key={`${key}-${i}`}>
            <circle
              cx={x(i)}
              cy={y(points[i][key])}
              r={4}
              fill={BOOK_LINES[key]}
              stroke={theme.bg}
              strokeWidth={2}
            />
            <text
              x={x(i) + dx}
              y={y(points[i][key]) - 8}
              textAnchor={anchor}
              style={{ fontSize: 11 }}
              fontWeight={700}
              fill={theme.fg}
            >
              {f.compact(points[i][key])}
            </text>
          </g>
        ))}
        {xLabels.map((i, n) => (
          <text
            key={i}
            x={x(i)}
            y={CHART_H - 4}
            textAnchor={n === 0 ? 'start' : n === xLabels.length - 1 ? 'end' : 'middle'}
            style={{ fontSize: 10 }}
            fill={theme.muted}
          >
            {f.day(points[i].date)}
          </text>
        ))}
      </svg>
    </Flex>
  );
};

export const GeneralBookRushSlide = ({ data, theme }: GeneralSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { bookRush } = data;

  return (
    <>
      <Eyebrow color={theme.accent}>{t('books-eyebrow')}</Eyebrow>
      <Display size="52px" lineHeight="0.92">
        {f.day(bookRush.updateDate)}
      </Display>
      <Text fontSize="15px" lineHeight="1.4">
        {t.rich('books-text', {
          days: bookRush.days,
          count: f.number(bookRush.books),
          b: (chunk) => <Bold color={theme.accent}>{chunk}</Bold>,
        })}
      </Text>
      <Grid templateColumns="repeat(3, 1fr)" gap="8px">
        {bookRush.examples.map(({ item, start, end }) => (
          <Flex
            key={item.name}
            direction="column"
            gap="4px"
            p="8px"
            borderRadius="12px"
            bg={lightRow}
            minW={0}
          >
            <Flex align="center" justify="space-between" gap="4px">
              <ItemThumb src={item.image} alt={item.name} size={40} />
              <Text
                className={displayFont.className}
                fontWeight={800}
                fontSize="20px"
                color={theme.accent}
              >
                ×{f.number(Math.round(end / start))}
              </Text>
            </Flex>
            <Text fontSize="12px" fontWeight={700} lineHeight="1.2" lineClamp={2} minH="2.4em">
              {item.name}
            </Text>
            <Text fontSize="11px" color={theme.muted}>
              {f.compact(start)} → {f.compact(end)}
            </Text>
          </Flex>
        ))}
      </Grid>
      <BookCollectionChart data={data} theme={theme} />
    </>
  );
};

type PersonalitySlideProps = GeneralSlideProps & {
  id: QuestionId;
  picked?: NeopianType;
  onPick: (type: NeopianType) => void;
};

/** A personality question: one option per type, no right answer, the pick can change. */
export const PersonalitySlide = ({ data, theme, id, picked, onPick }: PersonalitySlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const index = PERSONALITY_QUESTIONS.findIndex((question) => question.id === id);
  const question = PERSONALITY_QUESTIONS[index];

  return (
    <>
      <Eyebrow color={theme.accent}>
        {t('question-eyebrow', { current: index + 1, total: PERSONALITY_QUESTIONS.length })}
      </Eyebrow>
      <Display size="28px" lineHeight="1.1">
        {t(`question-${id}-title`, { year: data.year })}
      </Display>
      <Flex direction="column" gap="8px">
        {question.options.map((type) => {
          const isPicked = picked === type;

          return (
            <Button
              key={type}
              h="auto"
              minH="52px"
              p="10px 14px"
              borderRadius="12px"
              justifyContent="flex-start"
              whiteSpace="normal"
              textAlign="left"
              bg={isPicked ? theme.accent : theme.track}
              color={isPicked ? theme.bg : theme.fg}
              aria-pressed={isPicked}
              onClick={() => onPick(type)}
            >
              <Text fontSize="14px" fontWeight={700} lineHeight="1.25">
                {t(`question-${id}-${type}`)}
              </Text>
            </Button>
          );
        })}
      </Flex>
      <Text fontSize="13px" color={theme.muted}>
        {t('question-hint')}
      </Text>
    </>
  );
};

type TriviaSlideProps = GeneralSlideProps & {
  id: TriviaId;
  picked?: number;
  onPick: (index: number) => void;
};

/** Bonus trivia: reveals the right answer and doesn't count for the type. */
export const TriviaSlide = ({ data, theme, id, picked, onPick }: TriviaSlideProps) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const trivia = data.trivia[id];
  const answer = trivia.options[0];
  const revealed = picked !== undefined;
  const current = TRIVIA_ORDER.indexOf(id) + 1;

  // NP gained or lost: the options are ranked by NP, so a % could point at another item
  const delta = (option: TriviaOption) => {
    const value = option.end - option.start;
    return `${value > 0 ? '+' : '−'}${f.compact(Math.abs(value))}`;
  };

  return (
    <>
      <Eyebrow color={theme.accent}>
        {t('bonus-eyebrow', { current, total: TRIVIA_ORDER.length })}
      </Eyebrow>
      <Display size="28px" lineHeight="1.1">
        {t(`quiz-${id}-title`, { year: data.year })}
      </Display>
      <Flex direction="column" gap="8px">
        {trivia.order.map((i) => {
          const option = trivia.options[i];
          const isAnswer = i === 0;
          const isPicked = picked === i;
          const highlight = revealed && isAnswer;

          return (
            <Button
              key={i}
              h="auto"
              minH="52px"
              p="6px 12px 6px 6px"
              borderRadius="12px"
              justifyContent="flex-start"
              gap="10px"
              whiteSpace="normal"
              textAlign="left"
              bg={highlight ? theme.accent : theme.track}
              color={highlight ? theme.bg : theme.fg}
              opacity={revealed && !isAnswer && !isPicked ? 0.6 : 1}
              border="2px solid"
              borderColor={revealed && isPicked && !isAnswer ? theme.fg : 'transparent'}
              disabled={revealed}
              _disabled={{ cursor: 'default' }}
              onClick={() => onPick(i)}
            >
              <ItemThumb src={option.item.image} alt="" />
              <Flex direction="column" flex="1" gap="2px">
                <Text fontSize="14px" fontWeight={700} lineHeight="1.2">
                  {option.item.name}
                </Text>
                {revealed && (
                  <Text fontSize="12px" fontWeight={500}>
                    {`${f.compact(option.start)} → ${f.compact(option.end)} NP (${delta(option)})`}
                  </Text>
                )}
              </Flex>
              {revealed && (isAnswer || isPicked) && (
                <Text fontSize="18px" fontWeight={700}>
                  {isAnswer ? '✓' : '✗'}
                </Text>
              )}
            </Button>
          );
        })}
      </Flex>
      {revealed ? (
        <Text fontSize="14px" lineHeight="1.45">
          <Text as="span" fontWeight={700}>
            {picked === 0 ? t('quiz-right') : t('quiz-wrong')}
          </Text>{' '}
          {t.rich(`quiz-${id}-answer`, {
            item: answer.item.name,
            start: f.compact(answer.start),
            end: f.compact(answer.end),
            delta: f.compact(Math.abs(answer.end - answer.start)),
            b: (chunk: ReactNode) => <strong>{chunk}</strong>,
          })}
        </Text>
      ) : (
        <Text fontSize="13px" color={theme.muted}>
          {t('bonus-hint', { year: data.year })}
        </Text>
      )}
    </>
  );
};

/** The fact of the year shown with each type. */
const useTypeFact = (data: GeneralReviewData) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const { speculator, collector, fashionista, oldschool } = data.neopianTypes;
  const year = data.year;

  return (type: NeopianType) => {
    if (type === 'speculator')
      return t('type-speculator-fact', {
        item: speculator.item.name,
        price: f.compact(speculator.price),
        count: f.number(speculator.seen),
        year,
      });
    if (type === 'collector')
      return t('type-collector-fact', { count: f.number(collector.albumItems), year });
    if (type === 'fashionista')
      return t('type-fashionista-fact', {
        total: f.number(fashionista.nc),
        wearables: f.number(fashionista.wearables),
        styles: f.number(fashionista.petStyles),
        year,
      });
    return t('type-oldschool-fact', {
      total: f.number(oldschool.np),
      r101: f.number(oldschool.r101),
      noTrade: f.number(oldschool.noTrade),
      year,
    });
  };
};

export const GeneralResultSlide = ({
  data,
  theme,
  answers,
}: GeneralSlideProps & { answers: Answers }) => {
  const t = useTranslations('ReviewGeneral');
  const factOf = useTypeFact(data);
  const type = getNeopianType(answers.personality);

  if (!type)
    return (
      <>
        <Eyebrow color={theme.accent}>{t('result-eyebrow', { year: data.year })}</Eyebrow>
        <Display size="52px" lineHeight="0.95">
          {t('result-generic', { year: data.year })}
        </Display>
        <Text fontSize="16px" lineHeight="1.45">
          {t('result-generic-text', { year: data.year })}
        </Text>
        <Text fontSize="14px" color={theme.muted}>
          {t('result-generic-cta')}
        </Text>
      </>
    );

  const item = data.neopianTypes[type].item;
  const hero: TypeHero = NEOPIAN_TYPE_ART[type] ?? {
    src: item.image,
    alt: item.name,
    fit: 'contain',
  };
  const counts = countAnswers(answers.personality);
  const scores = [type, ...NEOPIAN_TYPES.filter((other) => other !== type)]
    .map((scored) => ({ type: scored, count: counts[scored] }))
    .sort((a, b) => (a.type === type ? -1 : b.type === type ? 1 : b.count - a.count))
    .map(({ type: scored, count }) => ({
      name: t(`type-${scored}`),
      value: (count / PERSONALITY_QUESTIONS.length) * 100,
      label: `${count}/${PERSONALITY_QUESTIONS.length}`,
    }));

  return (
    <TypeResult
      hero={hero}
      eyebrow={t('result-eyebrow', { year: data.year })}
      typeName={t(`type-${type}`)}
      scoresTitle={t('result-scores-title')}
      scores={scores}
      heroHeight={GENERAL_HERO_HEIGHT}
    >
      <Flex direction="column" gap="6px">
        <Text fontSize="15px" lineHeight="1.4">
          {t(`type-${type}-text`)}
        </Text>
        <Text fontSize="14px" fontWeight={700} lineHeight="1.35">
          {t(`type-${type}-joke`)}
        </Text>
      </Flex>
      <Flex direction="column" gap="4px" p="10px 14px" borderRadius="12px" bg={theme.track}>
        <Text className={pixelFont.className} fontSize="11px" letterSpacing="0.06em">
          {t('numbers-eyebrow')}
        </Text>
        <Text fontSize="13px" lineHeight="1.4">
          {factOf(type)}
        </Text>
      </Flex>
    </TypeResult>
  );
};

/**
 * 549px of content - 8 (margin) - 48 (gaps) - 107 (text and joke) - 77 (fact) - 160 (scores) =
 * 149, for the longest texts in EN and PT (Investor). The texts are fixed, so 4px of slack.
 */
const GENERAL_HERO_HEIGHT = 145;

/** Art for the type image of each Neopian type. A type without art uses its item. */
export const NEOPIAN_TYPE_ART: Partial<Record<NeopianType, TypeHero>> = {
  speculator: {
    src: 'https://images.neopets.com/images/nigel_car.gif',
    alt: 'Nigel in his red sports car',
    fit: 'cover',
  },
  collector: {
    src: 'https://images.neopets.com/games/new_tradingcards/lg_stamp_jubilee_2006.gif',
    alt: 'Kadoatie sleeping on a stamp album',
    fit: 'cover',
    position: 'center 50%',
  },
  fashionista: {
    src: 'https://images.neopets.com/games/clicktoplay/fg_805.gif',
    alt: 'Neopet posing in a stylish outfit under the spotlights',
    fit: 'cover',
  },
  oldschool: {
    src: 'https://images.neopets.com/images/beta/beta-exit.jpg',
    alt: 'Explorer Neopet climbing down a rope into a cave',
    fit: 'cover',
    position: 'center 30%',
  },
};

const countAnswers = (answers: PersonalityAnswers) => {
  const counts = Object.fromEntries(NEOPIAN_TYPES.map((type) => [type, 0])) as Record<
    NeopianType,
    number
  >;
  Object.values(answers).forEach((type) => {
    if (type) counts[type]++;
  });
  return counts;
};

/** The 1080x1920 story image of the General chapter, drawn at 405x720. */
export const GeneralShareCard = ({
  data,
  answers,
  innerRef,
}: {
  data: GeneralReviewData;
  answers: Answers;
  innerRef?: Ref<HTMLDivElement>;
}) => {
  const t = useTranslations('ReviewGeneral');
  const f = useGeneralFormat();
  const type = getNeopianType(answers.personality);
  const counts = countAnswers(answers.personality);
  const total = PERSONALITY_QUESTIONS.length;
  const item = type ? data.neopianTypes[type].item : null;
  const hero: TypeHero = type
    ? (NEOPIAN_TYPE_ART[type] ?? { src: item!.image, alt: item!.name, fit: 'contain' })
    : { src: LOGO, alt: '', fit: 'contain' };
  // the result first, then the most picked types; without a result (skipped questions), no highlight
  const stats = [...NEOPIAN_TYPES]
    .sort((a, b) => (a === type ? -1 : b === type ? 1 : counts[b] - counts[a]))
    .map((scored) => ({
      name: t(`type-${scored}`),
      value: (counts[scored] / total) * 100,
      label: `${counts[scored]}/${total}`,
    }));

  return (
    <TypeTradingCard
      innerRef={innerRef}
      header={<ShareHeader brand={t('brand', { year: data.year })} />}
      name={type ? t(`type-${type}`) : t('result-generic', { year: data.year })}
      year={data.year}
      hero={hero}
      heroHeight={230}
      flavor={type ? t(`type-${type}-joke`) : t('result-generic-text', { year: data.year })}
      statsTitle={t('story-answers')}
      stats={stats}
      highlightFirst={!!type}
      after={
        <Text fontSize="14px" lineHeight="1.4" mt="6px">
          {t('story-challenge')}
        </Text>
      }
      footer={
        <ShareFooter url="itemdb.com.br" note={t('story-until', { date: f.day(data.dataUntil) })} />
      }
    />
  );
};

export const GeneralShareSlide = ({
  data,
  theme,
  answers,
  onNextChapter,
}: GeneralSlideProps & { answers: Answers; onNextChapter?: () => void }) => {
  const t = useTranslations('ReviewGeneral');
  const share = useShareImage({
    fileName: `itemdb-review-${data.year}.png`,
    title: t('seo-title', { year: data.year }),
    text: t('share-text', { year: data.year }),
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
        {t('share-title')}
      </Text>
      <SharePreview share={share}>
        <GeneralShareCard data={data} answers={answers} innerRef={share.cardRef} />
      </SharePreview>
      {onNextChapter && (
        <Button
          minH="48px"
          borderRadius="12px"
          bg={COLORS.panel}
          color={COLORS.cream}
          justifyContent="space-between"
          fontWeight={400}
          onClick={onNextChapter}
        >
          <Text as="span">
            {t.rich('next-chapter', { b: (chunk) => <strong>{chunk}</strong> })}
          </Text>
          <Text as="span" color={theme.accent}>
            →
          </Text>
        </Button>
      )}
    </>
  );
};

type Step =
  | { kind: 'slide'; theme: SlideTheme; Slide: ComponentType<GeneralSlideProps> }
  | { kind: 'question'; theme: SlideTheme; id: QuestionId }
  | { kind: 'trivia'; theme: SlideTheme; id: TriviaId }
  | { kind: 'result'; theme: SlideTheme }
  | { kind: 'share'; theme: SlideTheme };

// each question comes right before the slide with the data on the same subject
const STEPS: Step[] = [
  { kind: 'slide', theme: 'lime', Slide: GeneralIntroSlide },
  { kind: 'question', theme: 'cream', id: 'free-hour' },
  { kind: 'slide', theme: 'dark', Slide: GeneralNumbersSlide },
  { kind: 'slide', theme: 'dark', Slide: GeneralViewedSlide },
  { kind: 'slide', theme: 'cream', Slide: GeneralOpenablesSlide },
  { kind: 'question', theme: 'lime', id: 'trade-offer' },
  { kind: 'slide', theme: 'dark', Slide: GeneralNcSlide },
  { kind: 'question', theme: 'cream', id: 'dream-item' },
  { kind: 'slide', theme: 'dark', Slide: GeneralAuctionsSlide },
  { kind: 'question', theme: 'lime', id: 'jackpot' },
  { kind: 'slide', theme: 'dark', Slide: GeneralInflationSlide },
  { kind: 'slide', theme: 'lime', Slide: GeneralFrontierSlide },
  { kind: 'question', theme: 'cream', id: 'sdb' },
  { kind: 'slide', theme: 'lime', Slide: GeneralStampAlbumSlide },
  { kind: 'question', theme: 'cream', id: 'quest-pool' },
  { kind: 'slide', theme: 'loss', Slide: GeneralQuestLogSlide },
  { kind: 'question', theme: 'lime', id: 'books' },
  { kind: 'slide', theme: 'cream', Slide: GeneralBookRushSlide },
  { kind: 'trivia', theme: 'lime', id: 'rise' },
  { kind: 'trivia', theme: 'loss', id: 'drop' },
  { kind: 'result', theme: 'cream' },
  { kind: 'share', theme: 'dark' },
];

export const GENERAL_SLIDE_COUNT = STEPS.length;

const RESULT_INDEX = STEPS.findIndex((step) => step.kind === 'result');

type GeneralStoriesProps = {
  data?: GeneralReviewData;
  onExit?: () => void;
  onNextChapter?: () => void;
};

export const GeneralStories = ({
  data = GENERAL_REVIEW,
  onExit,
  onNextChapter,
}: GeneralStoriesProps) => {
  const t = useTranslations('ReviewGeneral');
  // lives here so answers survive going back and forth between slides
  const [answers, setAnswers] = useState<Answers>(NO_ANSWERS);
  const track = useMemo(() => reviewTracker('general'), []);
  // the result is logged again only if the answers changed it
  const loggedResult = useRef<string | null>(null);

  const handleSlideChange = (index: number) => {
    if (index !== RESULT_INDEX) return;
    const type = getNeopianType(answers.personality) ?? 'generic';
    if (loggedResult.current === type) return;
    loggedResult.current = type;
    track('review-result', { type, answered: Object.keys(answers.personality).length });
  };

  const stories: Story[] = STEPS.map((step) => ({
    theme: step.theme,
    // the share step has its own story image
    shareable: step.kind !== 'share',
    render: (colors: SlideThemeColors) => {
      if (step.kind === 'question')
        return (
          <PersonalitySlide
            data={data}
            theme={colors}
            id={step.id}
            picked={answers.personality[step.id]}
            onPick={(type) => {
              track('review-answer', { question: step.id, answer: type });
              setAnswers((prev) => ({
                ...prev,
                personality: { ...prev.personality, [step.id]: type },
              }));
            }}
          />
        );
      if (step.kind === 'trivia')
        return (
          <TriviaSlide
            data={data}
            theme={colors}
            id={step.id}
            picked={answers.trivia[step.id]}
            onPick={(index) => {
              // the first option is always the right answer
              track('review-trivia', { question: step.id, correct: index === 0 });
              setAnswers((prev) => ({ ...prev, trivia: { ...prev.trivia, [step.id]: index } }));
            }}
          />
        );
      if (step.kind === 'result')
        return <GeneralResultSlide data={data} theme={colors} answers={answers} />;
      if (step.kind === 'share')
        return (
          <GeneralShareSlide
            data={data}
            theme={colors}
            answers={answers}
            onNextChapter={onNextChapter}
          />
        );
      const { Slide } = step;
      return <Slide data={data} theme={colors} />;
    },
  }));

  return (
    <ReviewTrackContext value={track}>
      <StoriesPlayer
        brand={t('brand', { year: data.year })}
        onExit={onExit}
        stories={stories}
        onSlideChange={handleSlideChange}
        share={{
          fileName: `itemdb-review-${data.year}`,
          title: t('seo-title', { year: data.year }),
          text: t('slide-share-text', { year: data.year }),
        }}
      />
    </ReviewTrackContext>
  );
};
