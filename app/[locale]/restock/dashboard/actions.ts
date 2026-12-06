'use server';

import { cookies } from 'next/headers';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { normalizeFilterPreset, type PeriodFilter, type PeriodPreset } from '@utils/restock';
import {
  RESTOCK_SUMMARY_STYLES,
  renderRestockSummaryCard,
} from '@utils/restockSummary/renderRestockSummaryCard';
import type { RestockSummaryStats, RestockSummaryStyle } from './types';

const VALID_PRESETS = new Set<PeriodPreset>(['lastSession', 'today', 'yesterday', 'halfPriceDay']);

function sanitizeFilter(input: PeriodFilter): PeriodFilter {
  const preset = input.preset && VALID_PRESETS.has(input.preset) ? input.preset : null;
  const timePeriod =
    typeof input.timePeriod === 'number' && Number.isFinite(input.timePeriod)
      ? input.timePeriod
      : 30;
  const timestamp =
    typeof input.timestamp === 'number' && Number.isFinite(input.timestamp)
      ? input.timestamp
      : null;
  const shops =
    input.shops === 'all'
      ? 'all'
      : Number.isFinite(Number(input.shops))
        ? String(Number(input.shops))
        : 'all';

  return normalizeFilterPreset({
    timePeriod,
    shops,
    timestamp,
    preset,
  });
}

/**
 * Updates the persisted restock filter cookie; Next.js automatically re-renders
 * the current route's Server Components in the same round-trip.
 */
export async function updateRestockDashboardFilter(filter: PeriodFilter): Promise<PeriodFilter> {
  const normalized = sanitizeFilter(filter);
  const cookieStore = await cookies();

  cookieStore.set('restockFilter2025', JSON.stringify(normalized), {
    expires: new Date('2030-01-01'),
    path: '/',
  });

  return normalized;
}

export type GenerateRestockSummaryInput = {
  stats: RestockSummaryStats;
  style: RestockSummaryStyle;
  locale: string;
  periodLabel: string;
  periodShort: string;
  hideUsername: boolean;
  hideMisses: boolean;
};

export async function generateRestockSummaryImage(
  input: GenerateRestockSummaryInput
): Promise<string | null> {
  const { user } = await getServerCurrentUser();
  if (!user) return null;

  const style: RestockSummaryStyle = RESTOCK_SUMMARY_STYLES.includes(input.style)
    ? input.style
    : 'stamps';
  const locale: 'en' | 'pt' = input.locale.startsWith('pt') ? 'pt' : 'en';

  const png = await renderRestockSummaryCard({
    style,
    locale,
    username: input.hideUsername ? null : (user.username ?? 'itemdb user'),
    periodLabel: input.periodLabel.slice(0, 48),
    periodShort: input.periodShort.slice(0, 14),
    estProfit: input.stats.estProfit,
    estRevenue: input.stats.estRevenue,
    itemsBought: input.stats.itemsBought,
    totalClicks: input.stats.totalClicks,
    totalRefreshes: input.stats.totalRefreshes,
    durationMs: input.stats.durationMs,
    fastestBuyMs: input.stats.fastestBuyMs,
    favoriteShopId: input.stats.favoriteShopId,
    lostCount: input.stats.lostCount,
    lostValue: input.stats.lostValue,
    hideMisses: Boolean(input.hideMisses),
    hottestBought: input.stats.hottestBought.slice(0, 5),
  });

  return `data:image/png;base64,${png.toString('base64')}`;
}
