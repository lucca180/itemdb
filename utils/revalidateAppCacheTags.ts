import { revalidateTag } from 'next/cache';
import {
  HomeRevalidateTags,
  ItemRevalidateTags,
  itemRootTag,
  listMutationCacheTags,
  requiresImmediateRevalidation,
  type AppCacheTag,
} from '@utils/appCacheTags';

export type RevalidateAppCacheTagsOptions = {
  /** Expire every tag immediately: the next read waits for fresh data instead of a stale one. */
  immediate?: boolean;
};

/**
 * Revalidates App Router cache tags from Route Handlers / Server Actions.
 * List tags (see {@link requiresImmediateRevalidation}) and every tag with `immediate` expire
 * immediately; the rest are stale-while-revalidate (`'max'`).
 *
 * Pages Router code can't call `revalidateTag`: use `triggerAppRevalidation`, which goes
 * through `/api/internal/revalidate` and ends up here. Server Actions that need
 * read-your-own-writes should use `updateTag` instead.
 */
export function revalidateAppCacheTags(
  tags: AppCacheTag[],
  { immediate = false }: RevalidateAppCacheTagsOptions = {}
): void {
  for (const tag of tags) {
    if (immediate || requiresImmediateRevalidation(tag)) {
      revalidateTag(tag, { expire: 0 });
    } else {
      revalidateTag(tag, 'max');
    }
  }
}

/** Revalidates every cache affected by a list item mutation (list pages + owner's lists). */
export function revalidateListMutationCaches(username: string, listId: number): void {
  revalidateAppCacheTags(listMutationCacheTags(username, listId));
}

/**
 * A new current price for an item (admin price flows). The item record and its price history
 * expire now (see `ItemRevalidateTags.prices`); the rest of the item page and the home's latest
 * prices refresh in the background. The price process does the same in bulk through
 * `triggerAppRevalidation` (Pages Router).
 */
export function revalidateItemPriceCaches(itemId: number): void {
  revalidateAppCacheTags([...ItemRevalidateTags.prices(itemId)], { immediate: true });
  revalidateAppCacheTags([itemRootTag(itemId), HomeRevalidateTags.latestPrices]);
}
