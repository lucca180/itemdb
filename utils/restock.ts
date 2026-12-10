import { tz } from '@date-fns/tz';
import { endOfDay, setDate, startOfDay, subDays, subMonths } from 'date-fns';
import type { RestockStats } from '@types';

export type ShopRankingEntry = RestockStats['shopRanking'][number];

export const compareShopRankingEntries = (a: ShopRankingEntry, b: ShopRankingEntry) => {
  const aHasProfit = a.estProfit !== null;
  const bHasProfit = b.estProfit !== null;

  if (aHasProfit && bHasProfit) return b.estProfit! - a.estProfit!;
  if (aHasProfit) return -1;
  if (bHasProfit) return 1;

  return b.estRevenue - a.estRevenue;
};

export type TimeInterval = [start: number, end: number];

/**
 * Total time covered by the intervals, counting overlaps only once.
 * Sessions in simultaneous tabs overlap, so summing them inflates the time spent restocking.
 */
export const getMergedDuration = (intervals: TimeInterval[]) => {
  const sorted = intervals.filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);

  let total = 0;
  let currentStart = 0;
  let currentEnd = -Infinity;

  for (const [start, end] of sorted) {
    if (start > currentEnd) {
      if (currentEnd > currentStart) total += currentEnd - currentStart;
      currentStart = start;
      currentEnd = end;
    } else if (end > currentEnd) {
      currentEnd = end;
    }
  }

  if (currentEnd > currentStart) total += currentEnd - currentStart;

  return total;
};

/** Longest gap between refreshes that still counts as time spent restocking */
export const MAX_IDLE_GAP = 5 * 60 * 1000;

/**
 * Splits a session into the stretches where the user was refreshing.
 * Gaps longer than `maxGap` (a tab left open, a break) are left out.
 */
export const getSessionActiveIntervals = (
  startedAt: number,
  endedAt: number,
  refreshes: number[],
  maxGap = MAX_IDLE_GAP
): TimeInterval[] => {
  const points = [startedAt, ...refreshes, endedAt].sort((a, b) => a - b);
  const intervals: TimeInterval[] = [];

  let start = points[0];
  let end = points[0];

  for (const point of points.slice(1)) {
    if (point - end > maxGap) {
      if (end > start) intervals.push([start, end]);
      start = point;
    }
    end = point;
  }

  if (end > start) intervals.push([start, end]);

  return intervals;
};

export const getShopRankingMetric = (entry: ShopRankingEntry) => ({
  amount: entry.estProfit ?? entry.estRevenue,
  isProfit: entry.estProfit !== null,
});

export type PeriodPreset = 'lastSession' | 'today' | 'yesterday' | 'halfPriceDay';

export type PeriodFilter = {
  timePeriod: number;
  shops: number | string;
  timestamp: number | null;
  preset?: PeriodPreset | null;
};

const NST = tz('America/Los_Angeles');

export const getNstEndOfDay = (timestamp: number) => endOfDay(timestamp, { in: NST }).getTime();

export const getRollingStartDate = (timePeriod: number) =>
  Date.now() - timePeriod * 24 * 60 * 60 * 1000;

export const getTodayTimestamp = () => startOfDay(new Date(), { in: NST }).getTime();

export const getYesterdayTimestamp = () =>
  startOfDay(subDays(new Date(), 1, { in: NST }), { in: NST }).getTime();

export const getLatestHalfPriceDayTimestamp = () => {
  const now = new Date();
  const hpdThisMonth = startOfDay(setDate(now, 3, { in: NST }), { in: NST });

  if (now.getTime() >= hpdThisMonth.getTime()) {
    return hpdThisMonth.getTime();
  }

  return startOfDay(setDate(subMonths(now, 1, { in: NST }), 3, { in: NST }), {
    in: NST,
  }).getTime();
};

export const getFilterSelectValue = (filter: PeriodFilter) => {
  if (filter.preset) return filter.preset;
  if (filter.timestamp) return 'customDate';

  return String(filter.timePeriod);
};

export const getPresetFilter = (value: string, baseFilter: PeriodFilter): PeriodFilter | null => {
  if (value === 'lastSession') {
    return { ...baseFilter, timePeriod: 0, timestamp: null, preset: 'lastSession' };
  }

  if (value === 'today') {
    return { ...baseFilter, timePeriod: 1, timestamp: getTodayTimestamp(), preset: 'today' };
  }

  if (value === 'yesterday') {
    return {
      ...baseFilter,
      timePeriod: 1,
      timestamp: getYesterdayTimestamp(),
      preset: 'yesterday',
    };
  }

  if (value === 'halfPriceDay') {
    return {
      ...baseFilter,
      timePeriod: 1,
      timestamp: getLatestHalfPriceDayTimestamp(),
      preset: 'halfPriceDay',
    };
  }

  return null;
};

export const normalizeFilterPreset = (filter: PeriodFilter): PeriodFilter => {
  if (!filter.preset) return filter;

  return getPresetFilter(filter.preset, filter) ?? filter;
};
