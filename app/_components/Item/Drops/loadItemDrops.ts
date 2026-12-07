import { cache } from 'react';
import { cacheLife } from 'next/cache';
import { getItemDrops, SKIP_ITEMS } from '@pages/api/v1/items/[id_name]/drops';
import { ItemService } from '@services/ItemService';
import { applyItemSectionCacheTags } from '@utils/item/applyItemCacheTags';
import type { ItemData, ItemOpenable, ItemV2For } from '@types';

/**
 * Loaders for the item page drops card.
 *
 * Two layers of data:
 * - ItemOpenable: openable metadata (pools, odds, drop rates) — no item records
 * - ItemV2For<'card'>[]: card data of each drop, used to render ItemCardV2. Cards, not full
 *   ItemData: boxes with hundreds of drops made this entry (and the page HTML) several times
 *   bigger, and the cards only show name, image, price and badges.
 */

export type ItemDropsCardData = {
  itemOpenable: ItemOpenable;
  dropItemData: ItemV2For<'card'>[];
};

async function fetchDropCardsByIids(internalIds: number[]): Promise<ItemV2For<'card'>[]> {
  if (internalIds.length === 0) return [];
  const items = await ItemService.getManyItems(
    { type: 'id', data: internalIds.map(String) },
    { intent: 'card', limit: internalIds.length }
  );
  return Object.values(items).sort((a, b) => a.internal_id - b.internal_id);
}

/**
 * Lifetime of the odds by how many openings back them. New openings don't revalidate the drops
 * tag (only admin drop edits and capsule syncs do), so time is what refreshes the odds: fast
 * while one opening still moves them, slow once they settle (one opening moves a rate by at most
 * ~100/N pp).
 */
function applyDropOddsCacheLife(openings: number) {
  if (openings >= 250) cacheLife({ stale: 300, revalidate: 60 * 60, expire: 24 * 60 * 60 });
  else if (openings >= 100) cacheLife({ stale: 300, revalidate: 10 * 60, expire: 60 * 60 });
  else cacheLife('itemFast');
}

const loadItemOpenableMetaCached = cache(
  async (internalId: number): Promise<ItemOpenable | null> => {
    'use cache';
    applyItemSectionCacheTags(internalId, 'drops');
    if (SKIP_ITEMS.includes(internalId)) {
      cacheLife('itemFast');
      return null;
    }
    const openable = await getItemDrops(internalId);
    applyDropOddsCacheLife(openable?.openings ?? 0);
    return openable;
  }
);

export const loadItemOpenableMeta = cache(
  async (internalId: number, canOpen: string): Promise<ItemOpenable | null> => {
    if (canOpen === 'false') return null;
    return loadItemOpenableMetaCached(internalId);
  }
);

export const loadDropItemCardData = cache(
  async (parentInternalId: number, dropInternalIds: number[]): Promise<ItemV2For<'card'>[]> => {
    'use cache';
    applyItemSectionCacheTags(parentInternalId, 'drop-items');
    // The dropped items' own data (prices included). Only the parent's drop edits revalidate this
    // tag, so changes to the dropped items show up when it revalidates.
    cacheLife('itemSection');
    if (dropInternalIds.length === 0) return [];
    // Caller must pass IDs already sorted — order is part of the cache key. The ids stay in the
    // key: a drop first seen in an opening reaches the odds entry by time, and a new key gives it
    // a card at once instead of after this entry's own revalidation.
    return fetchDropCardsByIids(dropInternalIds);
  }
);

/**
 * True when the item page actually renders the drops card (accepted drops exist).
 * Cached hard — this boolean rarely flips. Drops-section tags still bust it on openings.
 */
const hasDisplayedDropsCached = cache(async (internalId: number): Promise<boolean> => {
  'use cache';
  applyItemSectionCacheTags(internalId, 'drops');
  cacheLife('days');
  const itemOpenable = await loadItemOpenableMetaCached(internalId);
  return Boolean(itemOpenable && Object.keys(itemOpenable.drops).length > 0);
});

export const hasDisplayedDrops = cache(
  async (internalId: number, canOpen: string): Promise<boolean> => {
    if (canOpen === 'false') return false;
    return hasDisplayedDropsCached(internalId);
  }
);

export async function loadItemDropsCardData(item: ItemData): Promise<ItemDropsCardData | null> {
  const itemOpenable = await loadItemOpenableMeta(item.internal_id, item.useTypes.canOpen);
  if (!itemOpenable) return null;

  const dropInternalIds = Object.keys(itemOpenable.drops)
    .map(Number)
    .sort((a, b) => a - b);
  const dropItemData = await loadDropItemCardData(item.internal_id, dropInternalIds);

  return { itemOpenable, dropItemData };
}
