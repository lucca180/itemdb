'use server';

import { cookies } from 'next/headers';
import { contributeCheck } from '@pages/api/v1/restock/wrapped-check';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { normalizeFilterPreset, type PeriodFilter, type PeriodPreset } from '@utils/restock';
import type { RestockWrappedEligibility } from './types';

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

export async function checkRestockWrappedEligibility(): Promise<RestockWrappedEligibility | null> {
  const { user } = await getServerCurrentUser();
  if (!user) return null;

  const { success, needTrades, needVotes } = await contributeCheck(user.id, 0.5);
  return {
    canWrapped: success,
    needTrades,
    needVotes,
  };
}
