import 'server-only';

import { cookies } from 'next/headers';
import { io } from 'next/cache';
import type { User } from '@types';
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
  RestockWrappedStats,
} from './types';

export type SignedInDashboardData = {
  filter: PeriodFilter;
  currentStats: RestockDashboardStats | null;
  pastSummary: RestockPastSummary | null;
  availableShopIds: number[];
  wrappedStats: RestockWrappedStats | null;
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

  const wrappedStats: RestockWrappedStats | null = currentStats
    ? {
        mostExpensiveBought: currentStats.mostExpensiveBought,
        hottestBought: currentStats.hottestBought.slice(0, 5),
        estRevenue: currentStats.estRevenue,
        mostPopularShop: currentStats.mostPopularShop,
      }
    : null;

  return {
    filter,
    currentStats,
    pastSummary,
    availableShopIds,
    wrappedStats,
    tip,
  };
}
