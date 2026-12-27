/** Next.js / Redis cache handlers: keep tags under this length (Next.js allows up to 256). */
export const MAX_CACHE_TAG_LENGTH = 200;

export function fitCacheTag(tag: string): string {
  return tag.length <= MAX_CACHE_TAG_LENGTH ? tag : tag.slice(0, MAX_CACHE_TAG_LENGTH);
}

/** Home page tags — must match `'use cache'` tags in App Router home sections. */
export const HOME_CACHE_TAGS = [
  'home-latest-items',
  'home-latest-nc-mall',
  'home-latest-wearable-items',
  'home-trending-items',
  'home-trending-lists',
  'home-latest-articles',
  'home-latest-prices',
  'home-event-card-lists',
  'home-new-item-count',
] as const;

export type HomeCacheTag = (typeof HOME_CACHE_TAGS)[number];

/** NC Mall hub tags — must match `'use cache'` tags in `app/server/ncMallHub.ts`. */
export const MALL_HUB_CACHE_TAGS = ['mall-hub', 'mall-hub-lebron', 'mall-hub-events'] as const;
export type MallHubCacheTag = (typeof MALL_HUB_CACHE_TAGS)[number];

/**
 * Item page Data Cache scopes — one tag per card/loader (`item-{id}-{scope}`).
 * Every `'use cache'` loader on the item page should use `itemSectionCacheTags(id, scope)`.
 */
export const ITEM_PAGE_CACHE_SCOPES = [
  /** The item record itself (`getCachedItem`), current price included. */
  'data',
  'mme',
  'dye',
  'recipes',
  'parent',
  'similar',
  'avy',
  'auction',
  'trade',
  'petpet',
  'drops',
  'drop-items',
  'nc-insights',
  'nc-mall',
  'lebron',
  'last-seen',
  'effects',
  'wearable',
  'colors',
  'lists',
  'markers',
  'np-prices',
  'trade-lists',
  'pet-style',
] as const;

export type ItemPageCacheScope = (typeof ITEM_PAGE_CACHE_SCOPES)[number];

/** Umbrella tag — present on every item section cache for broad invalidation. */
export type ItemRootCacheTag = `item-${number}`;

/** Section-scoped tag — invalidates a single card/loader. */
export type ItemSectionCacheTag = `item-${number}-${ItemPageCacheScope}`;

export type ItemScopedCacheTag = ItemRootCacheTag | ItemSectionCacheTag;

export type UserProfileCacheTag = `user-profile-${string}`;
export type UserAchievementsCacheTag = `user-achievements-${string}`;
export type UserListsCacheTag = `user-lists-${string}`;
export type UserMatchesCacheTag = `user-matches-${string}-${string}`;

export type UserListsPageCacheTag =
  UserProfileCacheTag | UserAchievementsCacheTag | UserListsCacheTag | UserMatchesCacheTag;

export const LIST_ITEM_CACHE_SCOPES = ['preload', 'full', 'full-owner'] as const;
export type ListItemCacheScope = (typeof LIST_ITEM_CACHE_SCOPES)[number];
export type ListItemsCacheTag = `list-items-${string}-${number}-${ListItemCacheScope}`;

/** Goal counter eligibility of an official list (stamp album with avatar / collection). */
export type GoalCounterAlbumCacheTag = `goal-counter-album-${number}`;

/** Species-exclusive clothes page (`/hub/outfits/[species]`). */
export type OutfitsSpeciesCacheTag = `outfits-${string}`;

/** Item page reached through an old slug (`SlugRedirect`); expires when an item takes the slug. */
export type ItemSlugRedirectCacheTag = `slug-redirect-item-${string}`;

/**
 * Data built from the official lists as a whole: `/lists/official`, its category pages, the stamp
 * albums and the home event cards. Expires on every official list change.
 */
export const OFFICIAL_LISTS_CACHE_TAG = 'official-lists' as const;
export type OfficialListsCacheTag = typeof OFFICIAL_LISTS_CACHE_TAG;

export type AppCacheTag =
  | HomeCacheTag
  | MallHubCacheTag
  | OfficialListsCacheTag
  | ItemSlugRedirectCacheTag
  | ItemScopedCacheTag
  | UserListsPageCacheTag
  | ListItemsCacheTag
  | GoalCounterAlbumCacheTag
  | OutfitsSpeciesCacheTag;

export function userProfileTag(username: string): UserProfileCacheTag {
  return fitCacheTag(`user-profile-${username}`) as UserProfileCacheTag;
}

export function userAchievementsTag(username: string): UserAchievementsCacheTag {
  return fitCacheTag(`user-achievements-${username}`) as UserAchievementsCacheTag;
}

export function userListsTag(username: string): UserListsCacheTag {
  return fitCacheTag(`user-lists-${username}`) as UserListsCacheTag;
}

export function userMatchesTag(viewerUsername: string, ownerUsername: string): UserMatchesCacheTag {
  return fitCacheTag(`user-matches-${viewerUsername}-${ownerUsername}`) as UserMatchesCacheTag;
}

export function listItemsTag(
  username: string,
  listId: number,
  scope: ListItemCacheScope
): ListItemsCacheTag {
  return fitCacheTag(`list-items-${username}-${listId}-${scope}`) as ListItemsCacheTag;
}

export function itemSlugRedirectTag(slug: string): ItemSlugRedirectCacheTag {
  return fitCacheTag(`slug-redirect-item-${slug}`) as ItemSlugRedirectCacheTag;
}

export function goalCounterAlbumTag(albumListId: number): GoalCounterAlbumCacheTag {
  return `goal-counter-album-${albumListId}`;
}

/** Species name or slug (`Aisha`, `aisha`, `jubjub`) → `outfits-aisha`. */
export function outfitsSpeciesTag(species: string): OutfitsSpeciesCacheTag {
  return `outfits-${species.toLowerCase()}`;
}

/** The list's own page and its owner's profile. */
export function listPageCacheTags(username: string, listId: number): AppCacheTag[] {
  return [
    listItemsTag(username, listId, 'preload'),
    listItemsTag(username, listId, 'full'),
    listItemsTag(username, listId, 'full-owner'),
    userListsTag(username),
  ];
}

/**
 * Tags invalidated together when list items or list metadata change. `username` is `'official'`
 * for official lists, which also expire `OFFICIAL_LISTS_CACHE_TAG`.
 */
export function listMutationCacheTags(username: string, listId: number): AppCacheTag[] {
  const tags = listPageCacheTags(username, listId);
  return username === 'official' ? [...tags, OFFICIAL_LISTS_CACHE_TAG] : tags;
}

/**
 * Mutation-driven revalidation must expire immediately — not SWR — so the next read
 * (e.g. refreshListData right after save) does not return stale cached rows.
 */
export function requiresImmediateRevalidation(tag: AppCacheTag): boolean {
  return (
    tag === OFFICIAL_LISTS_CACHE_TAG ||
    tag.startsWith('list-items-') ||
    tag.startsWith('user-lists-')
  );
}

export function itemRootTag(internalId: number): ItemRootCacheTag {
  return `item-${internalId}`;
}

export function itemSectionTag(internalId: number, scope: ItemPageCacheScope): ItemSectionCacheTag {
  return `item-${internalId}-${scope}`;
}

/**
 * Tags for item page section caches: root (PATCH item / delete) + section scope (targeted admin edits).
 */
export function itemSectionCacheTags(
  internalId: number,
  scope: ItemPageCacheScope
): readonly [ItemRootCacheTag, ItemSectionCacheTag] {
  return [itemRootTag(internalId), itemSectionTag(internalId, scope)];
}

/** Presets for `revalidateItem` — map admin mutations to the smallest tag set. */
export const ItemRevalidateTags = {
  /** Item PATCH/DELETE — invalidates every section carrying the root tag. */
  root: (internalId: number) => [itemRootTag(internalId)] as const,

  effects: (internalId: number) =>
    [itemSectionTag(internalId, 'effects'), itemSectionTag(internalId, 'wearable')] as const,

  drops: (internalId: number) =>
    [itemSectionTag(internalId, 'drops'), itemSectionTag(internalId, 'drop-items')] as const,

  petpet: (internalId: number) => [itemSectionTag(internalId, 'petpet')] as const,

  colors: (internalId: number) => [itemSectionTag(internalId, 'colors')] as const,

  /**
   * A new current price: the item record (price shown across the page) and the price history.
   * Revalidate with immediate expiry: a new price is critical.
   */
  prices: (internalId: number) =>
    [itemSectionTag(internalId, 'data'), itemSectionTag(internalId, 'np-prices')] as const,

  /** Outfit / general preview regeneration. */
  preview: (internalId: number) =>
    [itemSectionTag(internalId, 'wearable'), itemSectionTag(internalId, 'avy')] as const,
} as const;

export const HomeRevalidateTags = {
  latestItems: 'home-latest-items',
  latestNcMall: 'home-latest-nc-mall',
  latestWearableItems: 'home-latest-wearable-items',
  trendingItems: 'home-trending-items',
  trendingLists: 'home-trending-lists',
  latestArticles: 'home-latest-articles',
  latestPrices: 'home-latest-prices',
  eventCardLists: 'home-event-card-lists',
  newItemCount: 'home-new-item-count',
} as const satisfies Record<string, HomeCacheTag>;

export const MallHubRevalidateTags = {
  hub: 'mall-hub',
  lebron: 'mall-hub-lebron',
  events: 'mall-hub-events',
} as const satisfies Record<string, MallHubCacheTag>;

const ITEM_ROOT_TAG_PATTERN = /^item-(\d+)$/;
const ITEM_SECTION_TAG_PATTERN = /^item-(\d+)-([a-z][a-z0-9-]*)$/;

const USER_PROFILE_TAG_PATTERN = /^user-profile-[a-zA-Z0-9_]+$/;
const USER_ACHIEVEMENTS_TAG_PATTERN = /^user-achievements-[a-zA-Z0-9_]+$/;
const USER_LISTS_TAG_PATTERN = /^user-lists-[a-zA-Z0-9_]+$/;
const USER_MATCHES_TAG_PATTERN = /^user-matches-[a-zA-Z0-9_]+-[a-zA-Z0-9_]+$/;
const LIST_ITEMS_TAG_PATTERN = /^list-items-[a-zA-Z0-9_]+-\d+-(preload|full|full-owner)$/;
const GOAL_COUNTER_ALBUM_TAG_PATTERN = /^goal-counter-album-\d+$/;
const OUTFITS_SPECIES_TAG_PATTERN = /^outfits-[a-z]+$/;
// slugify output: lowercase word characters and hyphens
const ITEM_SLUG_REDIRECT_TAG_PATTERN = /^slug-redirect-item-[a-z0-9_-]+$/;

export function parseItemTagInternalId(tag: ItemScopedCacheTag): number {
  const rootMatch = tag.match(ITEM_ROOT_TAG_PATTERN);
  if (rootMatch) return Number(rootMatch[1]);

  const sectionMatch = tag.match(ITEM_SECTION_TAG_PATTERN);
  if (sectionMatch) return Number(sectionMatch[1]);

  throw new Error(`Invalid item cache tag: ${tag}`);
}

export function parseItemSectionTag(tag: ItemSectionCacheTag): {
  internalId: number;
  scope: ItemPageCacheScope;
} {
  const match = tag.match(ITEM_SECTION_TAG_PATTERN);
  if (!match) throw new Error(`Invalid item section cache tag: ${tag}`);

  const scope = match[2] as ItemPageCacheScope;
  if (!(ITEM_PAGE_CACHE_SCOPES as readonly string[]).includes(scope)) {
    throw new Error(`Unknown item page cache scope in tag: ${tag}`);
  }

  return { internalId: Number(match[1]), scope };
}

export function isAppCacheTag(tag: string): tag is AppCacheTag {
  if (tag.length > MAX_CACHE_TAG_LENGTH) return false;

  if ((HOME_CACHE_TAGS as readonly string[]).includes(tag)) return true;
  if ((MALL_HUB_CACHE_TAGS as readonly string[]).includes(tag)) return true;
  if (tag === OFFICIAL_LISTS_CACHE_TAG) return true;

  if (ITEM_ROOT_TAG_PATTERN.test(tag)) return true;

  const sectionMatch = tag.match(ITEM_SECTION_TAG_PATTERN);
  if (sectionMatch) {
    return (ITEM_PAGE_CACHE_SCOPES as readonly string[]).includes(sectionMatch[2]);
  }

  if (
    USER_PROFILE_TAG_PATTERN.test(tag) ||
    USER_ACHIEVEMENTS_TAG_PATTERN.test(tag) ||
    USER_LISTS_TAG_PATTERN.test(tag) ||
    USER_MATCHES_TAG_PATTERN.test(tag) ||
    LIST_ITEMS_TAG_PATTERN.test(tag) ||
    GOAL_COUNTER_ALBUM_TAG_PATTERN.test(tag) ||
    OUTFITS_SPECIES_TAG_PATTERN.test(tag) ||
    ITEM_SLUG_REDIRECT_TAG_PATTERN.test(tag)
  ) {
    return true;
  }

  return false;
}

/** Ensures item-scoped tags reference the same internal id (dev aid). */
export function assertTagsMatchInternalId(internalId: number, tags: readonly AppCacheTag[]): void {
  if (process.env.NODE_ENV === 'production') return;

  for (const tag of tags) {
    if (
      tag.startsWith('item-') &&
      parseItemTagInternalId(tag as ItemScopedCacheTag) !== internalId
    ) {
      throw new Error(`Tag ${tag} does not match internalId ${internalId}`);
    }
  }
}
