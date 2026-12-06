import { cache } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { cacheLifeNotFound } from '@app/utils/cacheLifeNotFound';
import { getItemForPage, getItemInternalId } from '@app/server/items';
import { getAuctionData, getTradeData } from '@app/server/items/tradingHistoryData';
import { getLebronItemData } from '@pages/api/v1/items/[id_name]/[tradings]';
import { ListService } from '@services/ListService';
import { getItemPrices } from '@pages/api/v1/items/[id_name]/prices';
import { getPetpetData } from '@pages/api/v1/items/[id_name]/petpet';
import { getNCTradeInsights } from '@pages/api/v1/mall/[iid]/insights';
import { getItemNCMall } from '@pages/api/v1/items/[id_name]/ncmall';
import { getLastSeen } from '@pages/api/v1/prices/stats';
import { applyItemSectionCacheTags } from '@utils/item/applyItemCacheTags';
import { getCachedTodayNST } from '@utils/getCachedNow';
import { shouldShowTradeLists } from '@utils/utils';
import { getManualPriceMarkers, resolveOfficialListMarkers } from '@app/server/items/priceMarkers';
import type {
  AvyData,
  InsightsResponse,
  ItemData,
  ItemEffect,
  ItemPetpetData,
  LebronTrade,
  NCMallData,
  UserList,
  WearableData,
} from '@types';
import { getItemEffects } from '@pages/api/v1/items/[id_name]/effects';
import { getSingleItemColor } from '@pages/api/v1/items/[id_name]/colors';
import { getWearableData } from '@pages/api/v1/items/[id_name]/wearable';
import { getItemParent } from '@pages/api/v1/items/[id_name]/drops';
import { getAvyData } from '@pages/api/v1/items/[id_name]/avys';
import { itemRootTag } from '@utils/appCacheTags';
import prisma from '@utils/prisma';
import { getAllNeopetsColors } from '@app/server/petColors';
import { getAllPetpetColors } from '@app/server/petpetCatalog';
import { allSpecies, findPetColorName, PET_COLORS_CACHE_TAG } from '@utils/pet-utils';
import {
  getComboPbOutfitIds,
  isPbWearableItem,
  parsePbOutfitComboCandidates,
  selectUniquePbOutfitCombo,
  type PbOutfitCombo,
} from '@utils/pbOutfits';
import {
  PRICE_TABLE_INITIAL_LIMIT,
  toPriceSummary,
} from '@app/_components/Item/Price/itemPriceUtils';

/**
 * Keyed only by `internalId` so every caller shares one cache entry per item — each miss runs
 * `getItemForPage` and its `after()` refresh, so extra keys mean duplicated work.
 * Resolve slugs/names with `getCachedItemInternalId` first.
 */
export const getCachedItem = cache(async (internalId: number) => {
  'use cache';
  const item = await getItemForPage(internalId, true);
  if (!item) {
    cacheLifeNotFound();
    return null;
  }

  // New prices expire `item-<id>-data` (price process, admin price flows); edits revalidate the
  // root tag. Callers' caches inherit both tags.
  cacheLife('itemSection');
  cacheTag(itemRootTag(item.internal_id));
  applyItemSectionCacheTags(item.internal_id, 'data');
  return item;
});

export const getCachedItemInternalId = cache(async (slugOrName: string) => {
  'use cache';
  const internalId = await getItemInternalId(slugOrName);

  if (!internalId) {
    // never cached so newly added items don't 404
    cacheLifeNotFound();
    return null;
  }

  // slug renames still work: the cached id loads the item and the route redirects to its new slug
  cacheLife('itemStatic');
  cacheTag(itemRootTag(internalId));
  return internalId;
});

const loadItemListCollections = cache(async (internalId: number, includeTrade: boolean) => {
  if (includeTrade) {
    applyItemSectionCacheTags(internalId, 'lists', 'trade-lists');
  } else {
    applyItemSectionCacheTags(internalId, 'lists');
  }
  return ListService.getItemLists(internalId, {
    includeOfficial: true,
    includeTrade,
    rankOfficial: true,
  });
});

export const getAllOfficialItemLists = cache(async (internalId: number, includeTrade = false) => {
  'use cache';
  const { official } = await loadItemListCollections(internalId, includeTrade);

  cacheLife('itemSection');

  return official;
});

/** Contexts that include the item, per official list id (list card footers). */
export const loadItemListContexts = cache(async (internalId: number, listIds: number[]) => {
  'use cache';
  // context mutations on official lists revalidate the 'lists' section of the items involved
  applyItemSectionCacheTags(internalId, 'lists');
  cacheLife('itemSection');

  return ListService.getItemListContexts(internalId, listIds);
});

export const getOfficialItemLists = cache(
  async (internalId: number, includeTrade = false): Promise<UserList[]> =>
    (await getAllOfficialItemLists(internalId, includeTrade)).filter(
      (list) => !list.officialTag.includes('Avatar')
    )
);

/**
 * Presentation-ready price markers for the item page (table/chart).
 * Uses the shared official-lists cache, then resolves dates/clamping server-side.
 */
/**
 * Presentation-ready price markers for the item page (table/chart).
 * Uses the shared official-lists cache, then resolves dates/clamping server-side.
 */
export const loadItemPriceMarkers = cache(
  async (internalId: number, firstSeen: string | null, includeTrade = false) => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'markers', 'lists');
    // Admin marker writes revalidate the markers tag
    cacheLife('itemSection');
    const itemRef = { internal_id: internalId, firstSeen };
    const [lists, manual] = await Promise.all([
      getOfficialItemLists(internalId, includeTrade),
      getManualPriceMarkers(itemRef),
    ]);
    return [...resolveOfficialListMarkers(lists, itemRef), ...manual];
  }
);

export const loadItemEffects = cache(async (internalId: number): Promise<ItemEffect[]> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'effects');
  cacheLife('itemStatic');
  const [fresh, colors, petpetColorEntries] = await Promise.all([
    getCachedItem(internalId),
    getAllNeopetsColors(),
    getAllPetpetColors(),
  ]);
  return getItemEffects(fresh ?? ({ internal_id: internalId } as ItemData), {
    colors,
    petpetColorEntries,
  });
});

export const loadItemColors = cache(async (internalId: number) => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'colors');
  cacheLife('itemStatic');
  const fresh = await getCachedItem(internalId);
  return getSingleItemColor(fresh ?? ({ internal_id: internalId } as ItemData));
});

export const loadItemWearableData = cache(async (internalId: number): Promise<WearableData> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'wearable');
  cacheLife('itemStatic');
  return getWearableData(internalId) as Promise<WearableData>;
});

export const loadNPPrices = cache(async (internalId: number) => {
  'use cache';
  // New prices expire the np-prices tag (price process, admin price flows)
  applyItemSectionCacheTags(internalId, 'np-prices');
  cacheLife('itemSection');
  return getItemPrices({ iid: internalId, includeUnconfirmed: true, limit: -1 });
});

export const loadNPPricesSummary = cache(async (internalId: number) => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'np-prices');
  cacheLife('itemSection');
  const prices = await getItemPrices({
    iid: internalId,
    includeUnconfirmed: true,
    limit: PRICE_TABLE_INITIAL_LIMIT + 1,
  });
  return toPriceSummary(prices, PRICE_TABLE_INITIAL_LIMIT);
});

/**
 * Short-lived on purpose: `expire` under 5 minutes keeps it out of prerenders, so it is a dynamic
 * hole read from the cache per request instead of capping every item shell's lifetime. Read it
 * inside a `<Suspense>`, and read any clock after it (a clock read in the prerender still counts).
 */
export const loadLastSeen = cache(async (internalId: number) => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'last-seen');
  cacheLife({ stale: 30, revalidate: 60, expire: 240 });
  return getLastSeen({ item_iid: internalId });
});

export const loadTradeLists = cache(async (internalId: number) => {
  'use cache';
  const item = await getCachedItem(internalId);
  if (!item || !shouldShowTradeLists(item, await getCachedTodayNST())) {
    cacheLife('itemMedium');
    return [];
  }
  const { trade } = await loadItemListCollections(internalId, true);

  cacheLife('itemSection');

  return trade;
});

export const loadPetpetData = cache(async (internalId: number): Promise<ItemPetpetData | null> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'petpet');
  cacheLife('itemStatic');
  const cachedItem = await getCachedItem(internalId);
  if (
    !cachedItem ||
    cachedItem.isNC ||
    cachedItem.isWearable ||
    cachedItem.isBD ||
    cachedItem.isNeohome
  ) {
    return null;
  }
  return getPetpetData(cachedItem);
});

export const loadNCTradeInsights = cache(
  async (internalId: number): Promise<InsightsResponse | null> => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'nc-insights');
    cacheLife('itemSection');
    return getNCTradeInsights(internalId);
  }
);

export const loadNCMallData = cache(async (internalId: number): Promise<NCMallData | null> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'nc-mall');
  cacheLife('itemSection');
  return getItemNCMall(internalId);
});

export const loadLebronTradeHistory = cache(
  async (internalId: number, itemName: string): Promise<LebronTrade[]> => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'lebron');
    cacheLife('itemFast');
    const data = await getLebronItemData(itemName);
    return data?.reports ?? [];
  }
);

export const loadItemAuctions = cache(async (internalId: number) => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'auction');
  cacheLife('itemSection');
  const [data, soldData] = await Promise.all([
    getAuctionData(internalId),
    getAuctionData(internalId, true),
  ]);

  return {
    recent: data.recent.slice(0, 20),
    totalSold: data.sold,
    soldMedianPrice: soldData.priceMedian,
  };
});

export const loadItemTrades = cache(async (internalId: number, includeRelisting: boolean) => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'trade');
  cacheLife('itemSection');
  const trades = await getTradeData(internalId, false, includeRelisting);
  return trades.recent.slice(0, 20);
});

export const loadItemParentData = cache(async (internalId: number): Promise<ItemData[]> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'parent');
  cacheLife('itemMedium');
  const { itemData } = await getItemParent(internalId);
  if (itemData.length === 0) return [];
  return [...itemData].sort((a, b) => (b.item_id ?? b.internal_id) - (a.item_id ?? a.internal_id));
});

export const loadAvyData = cache(
  async (internalId: number, includeTrade: boolean): Promise<AvyData[] | null> => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'avy', 'lists');
    cacheLife('homeSlow');
    const officialLists = await getAllOfficialItemLists(internalId, includeTrade);
    return getAvyData(internalId, officialLists);
  }
);

/** Displayable PetStyle row for item → Pet Styles Related Links. */
export type PetStyleLinkData = {
  speciesName: string;
  /** Null when colour-agnostic (`/{species}/unknown`). */
  colorName: string | null;
  series: string;
};

export const loadPetStyleForItem = cache(
  async (internalId: number): Promise<PetStyleLinkData | null> => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'pet-style');
    // `styles-sync` revalidates this tag when styles change; tag before the query so
    // `null` (no style yet) entries are invalidated too.
    cacheTag(PET_COLORS_CACHE_TAG);
    cacheLife('itemStatic');

    const row = await prisma.petStyle.findFirst({
      where: {
        needsReview: false,
        species_id: { not: null },
        OR: [{ item_iid: internalId }, { item: { canonical_id: internalId } }],
      },
      select: {
        species_id: true,
        color_id: true,
        series: true,
      },
    });

    if (row?.species_id == null) return null;

    const speciesName = allSpecies[String(row.species_id)];
    if (!speciesName) return null;

    if (row.color_id == null) {
      return { speciesName, colorName: null, series: row.series };
    }

    const colors = await getAllNeopetsColors();
    const colorName = findPetColorName(row.color_id, colors);
    if (!colorName) return null;

    return { speciesName, colorName, series: row.series };
  }
);

export const loadPbOutfitComboForItem = cache(
  async (
    internalId: number,
    itemName: string,
    itemType: ItemData['type'],
    isWearable: boolean
  ): Promise<PbOutfitCombo | null> => {
    'use cache';
    // Before the early return: without it the null entry falls back to the `default`
    // profile (never expires) and piles up in Redis across deploys.
    applyItemSectionCacheTags(internalId, 'wearable');
    cacheLife('itemStatic');

    // PB paint brushes and other non-wearable items cannot be outfit pieces. Keep this gate
    // before every fetch/query so ordinary item pages pay no PB-resolution cost.
    if (!isPbWearableItem({ type: itemType, isWearable })) return null;

    cacheTag(PET_COLORS_CACHE_TAG);

    const [wearableData, colors] = await Promise.all([
      loadItemWearableData(internalId),
      getAllNeopetsColors(),
    ]);

    // Stage 1 — cheap, pure inference. This may deliberately return multiple possibilities;
    // item names are legacy free-form data and are not sufficient proof of a combo.
    const candidates = parsePbOutfitComboCandidates(
      itemName,
      {
        canonicalSpecies: wearableData.canonicalSpecies,
        speciesNames: wearableData.species_name,
      },
      colors
    );
    if (candidates.length === 0) return null;

    // Stage 2 — read-only route validation. ColorSpecies is the set of combos the Rainbow Pool
    // knows how to render, so candidates without a known destination are discarded.
    const knownCombos = await prisma.colorSpecies.findMany({
      where: {
        OR: candidates.map((candidate) => ({
          species_id: candidate.speciesId,
          color_id: candidate.colorId,
        })),
      },
      select: { species_id: true, color_id: true },
    });
    const knownComboKeys = new Set(
      knownCombos.map((combo) => `${combo.species_id}:${combo.color_id}`)
    );
    const knownCandidates = candidates.filter((candidate) =>
      knownComboKeys.has(`${candidate.speciesId}:${candidate.colorId}`)
    );

    // Stage 3 — inverse-membership validation. A name match is accepted only if the existing
    // PB outfit lookup also places this exact item inside that colour × species outfit.
    const matches = (
      await Promise.all(
        knownCandidates.map(async (candidate) => {
          const outfitIds = await getComboPbOutfitIds(candidate.colorName, candidate.speciesName);
          return outfitIds.includes(internalId) ? candidate : null;
        })
      )
    ).filter((candidate): candidate is PbOutfitCombo => candidate !== null);

    // Fail closed: one semantic combo is safe to link; zero or conflicting combos produce no link.
    return selectUniquePbOutfitCombo(matches);
  }
);
