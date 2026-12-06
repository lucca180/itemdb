import 'server-only';

import { cookies } from 'next/headers';
import { io } from 'next/cache';
import { differenceInMilliseconds } from 'date-fns';
import type { User } from '@types';
import { getNpPriceValue } from '@utils/item/v2';
import {
  getNstEndOfDay,
  getRollingStartDate,
  normalizeFilterPreset,
  type PeriodFilter,
} from '@utils/restock';
import { getRestockDashboardStats } from './loadRestockDashboardStats';
import type {
  DashboardTip,
  RestockDashboardStats,
  RestockPastSummary,
  RestockSummaryStats,
} from './types';

export type SignedInDashboardData = {
  filter: PeriodFilter;
  currentStats: RestockDashboardStats | null;
  pastSummary: RestockPastSummary | null;
  availableShopIds: number[];
  summaryStats: RestockSummaryStats | null;
  tip: DashboardTip;
};

export const DEFAULT_RESTOCK_FILTER: PeriodFilter = {
  timePeriod: 30,
  shops: 'all',
  timestamp: null,
};

const tipList: DashboardTip[] = [
  {
    _id: 'Advanced Operators',
    tag: 'tip-advanced-operators',
    href: '/articles/advanced-search-queries',
  },
  {
    _id: 'Dynamic Lists',
    tag: 'tip-dynamic-lists',
    href: '/articles/checklists-and-dynamic-lists',
  },
  {
    _id: 'Price Calculator',
    tag: 'tip-price-calculator',
    href: '/tools/price-calculator',
  },
  {
    _id: 'Advanced Import',
    tag: 'tip-advanced-import',
    href: '/lists/import/advanced',
  },
];

function parseRestockFilterCookie(rawCookie?: string): Partial<PeriodFilter> {
  if (!rawCookie) return {};
  try {
    const parsed = JSON.parse(rawCookie);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<PeriodFilter>;
    }
  } catch {
    // Ignore malformed filter cookie and fall back to defaults.
  }
  return {};
}

export async function buildSignedInDashboardData(user: User): Promise<SignedInDashboardData> {
  const cookieStore = await cookies();

  // Picking a random tip and normalizing date-based presets read randomness/clock synchronously.
  await io();

  const tip = tipList[Math.floor(Math.random() * tipList.length)];
  const savedFilter = parseRestockFilterCookie(cookieStore.get('restockFilter2025')?.value);

  const filter: PeriodFilter = normalizeFilterPreset({
    ...DEFAULT_RESTOCK_FILTER,
    ...savedFilter,
  });

  const shopId = filter.shops === 'all' ? undefined : Number(filter.shops);

  const { currentStats, pastSummary, availableShopIds } = await getRestockDashboardStats({
    userId: user.id,
    startDate:
      filter.preset === 'lastSession'
        ? undefined
        : (filter.timestamp ?? getRollingStartDate(filter.timePeriod ?? 7)),
    endDate:
      filter.timestamp && filter.preset !== 'lastSession'
        ? getNstEndOfDay(filter.timestamp)
        : undefined,
    shopId: shopId !== undefined && Number.isFinite(shopId) ? shopId : undefined,
    limit: filter.preset === 'lastSession' ? 1 : undefined,
  });

  const summaryStats: RestockSummaryStats | null =
    currentStats && currentStats.hottestBought.length > 0
      ? {
          estProfit: currentStats.estProfit,
          estRevenue: currentStats.estRevenue,
          itemsBought: currentStats.totalBought.count,
          totalClicks: currentStats.totalClicks,
          totalRefreshes: currentStats.totalRefreshes,
          durationMs: currentStats.durationCount,
          fastestBuyMs: currentStats.fastestBuy?.timediff ?? null,
          favoriteShopId: currentStats.mostPopularShop.shopId,
          lostCount: currentStats.totalLost.count,
          lostValue: currentStats.totalLost.value,
          hottestBought: currentStats.hottestBought.slice(0, 5).map((entry) => {
            const rawDiff =
              !entry.restockItem?.notTrust &&
              entry.click?.buy_timestamp &&
              entry.restockItem?.timestamp
                ? differenceInMilliseconds(
                    new Date(entry.click.buy_timestamp),
                    new Date(entry.restockItem.timestamp)
                  )
                : null;

            return {
              name: entry.item.name,
              imageId: entry.item.image?.id ?? null,
              price: getNpPriceValue(entry.item.price),
              rarity: entry.item.rarity ?? null,
              boughtInMs: rawDiff !== null && rawDiff > 0 ? rawDiff : null,
            };
          }),
        }
      : null;

  return {
    filter,
    currentStats,
    pastSummary,
    availableShopIds,
    summaryStats,
    tip,
  };
}
