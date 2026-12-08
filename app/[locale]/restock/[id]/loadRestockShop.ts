import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { ItemService } from '@services/ItemService';
import { getSearchStats } from '@pages/api/v1/search/stats';
import type { ItemV2For, SearchFilters, SearchStats, ShopInfo } from '@types';
import { fitCacheTag } from '@utils/appCacheTags';
import { getRestockProfitV2 } from '@utils/item/v2';
import { removeOutliers, restockShopInfo, shopIDToCategory } from '@utils/utils';
import { INITIAL_MIN_PROFIT, RESTOCK_FILTER } from '@utils/restock-filters';
import { mean } from 'simple-statistics';

/** Items shipped in the SSR payload; the rest streams in via server action (tier 3). */
export const RESTOCK_PRELOAD_LIMIT = 32;

type RestockShopCounts = {
  totalItems: number;
  profitableCount: number;
  profitMean: number;
};

export type RestockShopItems = RestockShopCounts & {
  fullItems: ItemV2For<'card'>[];
};

/** What the page renders on the server: header counts and the first items. */
export type RestockShopSummary = RestockShopCounts & {
  initialItems: ItemV2For<'card'>[];
};

/**
 * Full profitable item list + header counts for a restock shop. Only the client
 * `loadRestockShopItems` action reads it whole; the page reads `getRestockShopSummary`.
 * Both are cached, so they share a single `ItemService.search` run.
 */
export async function getRestockShopItems(shopId: string): Promise<RestockShopItems> {
  'use cache';
  cacheTag(fitCacheTag(`restock-shop-${shopId}`));
  cacheLife({ stale: 600, revalidate: 600, expire: 3600 });

  const filters: SearchFilters = RESTOCK_FILTER(shopId);
  filters.restockProfit = '';
  const result = await ItemService.search('', filters, { intent: 'card' });

  const profitableItems = result.content.filter(
    (item) => (getRestockProfitV2(item) ?? 0) >= INITIAL_MIN_PROFIT
  );

  // unpriced items are always listed (sorted to the top) — they're usually the most valuable
  const profitableSet = new Set(profitableItems);
  const fullItems = result.content
    .filter((item) => isUnpriced(item) || profitableSet.has(item))
    .sort((a, b) => sortItemsByPriceDesc(a, b));

  return {
    totalItems: result.content.length,
    profitableCount: profitableItems.length,
    profitMean: computeProfitMean(profitableItems),
    fullItems,
  };
}

/**
 * Header counts and the first `RESTOCK_PRELOAD_LIMIT` items, in an entry of their own: the page
 * reads only this small entry, and the full list (hundreds of cards in big shops) is read once,
 * by the client action after hydration. On a miss it reads the full entry above.
 */
export async function getRestockShopSummary(shopId: string): Promise<RestockShopSummary> {
  'use cache';
  cacheTag(fitCacheTag(`restock-shop-${shopId}`));
  cacheLife({ stale: 600, revalidate: 600, expire: 3600 });

  const { fullItems, ...counts } = await getRestockShopItems(shopId);
  return { ...counts, initialItems: fullItems.slice(0, RESTOCK_PRELOAD_LIMIT) };
}

/** Facet stats for the filter modal — mirrors `/api/v1/search/stats?isRestock=true`. */
export async function getRestockShopStats(shopInfo: ShopInfo): Promise<SearchStats> {
  return getSearchStats('', {
    forceCategory: shopIDToCategory[shopInfo.id],
    isRestock: true,
  }) as Promise<SearchStats>;
}

function isUnpriced(item: ItemV2For<'card'>) {
  return item.price?.type !== 'np' || !item.price.value;
}

function sortItemsByPriceDesc(a: ItemV2For<'card'>, b: ItemV2For<'card'>) {
  const aPrice = a.price?.type === 'np' ? a.price.value : null;
  const bPrice = b.price?.type === 'np' ? b.price.value : null;
  return (
    (bPrice || Infinity) - (aPrice || Infinity) ||
    (b.ncValue?.minValue || Infinity) - (a.ncValue?.minValue || Infinity)
  );
}

function computeProfitMean(items: ItemV2For<'card'>[]) {
  const profits = items
    .map((item) => getRestockProfitV2(item, true))
    .filter((profit): profit is number => profit !== null);

  const cleanProfit = removeOutliers(profits, 1.75);
  if (!cleanProfit.length) return 0;
  return Math.round(mean(cleanProfit));
}

export function getSimilarShops(shopInfo: ShopInfo, limit = 3) {
  return Object.values(restockShopInfo)
    .filter((shop) => shop.id !== shopInfo.id && shop.category === shopInfo.category)
    .slice(0, limit);
}
