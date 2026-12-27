import Color from 'color';
import type { UserList } from '@types';
import {
  getOfficialCategory,
  getOfficialCategoryByTag,
  officialCategories,
  type OfficialCategoryConfig,
} from '@app/[locale]/lists/official/_categories';
import {
  FEATURED_EVENTS,
  getActiveFeaturedEvent,
  type FeaturedEventConfig,
} from '@app/[locale]/lists/official/_categories/featuredEvent';
import { matches, resolveCategory } from '@app/[locale]/lists/official/_categories/resolve';

export const UNCATEGORIZED_TAG = 'Uncategorized';

export type OfficialFamilyId = 'events' | 'daily' | 'collections' | 'games' | 'nc' | 'other';

export type OfficialFamilyDef = {
  id: OfficialFamilyId;
  tags: readonly string[];
};

/**
 * Static grouping of primary `officialTag[0]` values into 6 browsable families.
 * Any new/unmapped primary tag automatically falls into `other`.
 */
export const OFFICIAL_FAMILIES: readonly OfficialFamilyDef[] = [
  {
    id: 'events',
    tags: [
      'Winter Starlight Celebration',
      'Advent Calendar',
      'Altador Cup',
      'Altador Cup 2026',
      'Festival of Neggs',
      'Faerie Festival',
      'Festival of Fears',
      'Birthday Celebrations',
      'Trick-or-Treat',
      'Daily Dare',
      'Charity Corner',
      'Neopies',
      'Other Events',
    ],
  },
  {
    id: 'daily',
    tags: ['Dailies', 'Quest Log', 'Quests', 'Places', 'Battledome', 'Random Events'],
  },
  {
    id: 'collections',
    tags: ['Stamps', 'Avatar', 'Treasure Maps', 'Contests', 'Archived Bookshelf'],
  },
  {
    id: 'games',
    tags: ['Tales of Dacardia', 'Faerie Fragments', 'The Void Within', 'Plot'],
  },
  {
    id: 'nc',
    tags: ['NC Mall', 'NC Event', 'Wonderclaw', 'Shenanigifts', 'Dyeworks', 'Premium'],
  },
  {
    id: 'other',
    tags: ['Retired', UNCATEGORIZED_TAG],
  },
];

/** Exact order of the 4 1-click popular category chips in the `All` tab. */
export const POPULAR_CATEGORY_CHIPS = ['Quest Log', 'Stamps', 'Battledome', 'Dailies'] as const;

export type OfficialSortKey = 'newest' | 'oldest' | 'az' | 'za';

const FAMILY_LOOKUP = new Map<string, OfficialFamilyId>();
for (const family of OFFICIAL_FAMILIES) {
  for (const tag of family.tags) {
    FAMILY_LOOKUP.set(tag.toLowerCase(), family.id);
  }
}

/** Primary category of an official list: strictly `officialTag[0]`, ignoring secondary tags. */
export function primaryTagOf(list: UserList): string {
  const first = list.officialTag?.[0]?.trim();
  return first || UNCATEGORIZED_TAG;
}

/**
 * Checks whether a list belongs to `tag` (matching any tag in `officialTag`, case-insensitively,
 * or empty `officialTag` for `Uncategorized`). Matches the legacy `?cat=` filtering semantics.
 */
export function matchesOfficialTag(list: UserList, tag: string): boolean {
  const lower = tag.trim().toLowerCase();
  if (!lower) return false;
  const tags = list.officialTag ?? [];
  if (lower === UNCATEGORIZED_TAG.toLowerCase()) {
    return tags.length === 0 || !tags.some((t) => t.trim().length > 0);
  }
  return tags.some((t) => t.trim().toLowerCase() === lower);
}

/** Maps any primary tag to its family; unknown tags fall back to `other`. */
export function familyOfTag(tag: string): OfficialFamilyId {
  return FAMILY_LOOKUP.get(tag.trim().toLowerCase()) ?? 'other';
}

/** Series dates when set, otherwise `createdAt` (same rule as legacy `/lists/official`). */
export function getListDate(list: UserList): Date {
  return new Date(list.seriesStart ?? list.seriesEnd ?? list.createdAt);
}

export function sortByListDateDesc(a: UserList, b: UserList): number {
  return getListDate(b).getTime() - getListDate(a).getTime();
}

export function sortOfficialLists(lists: UserList[], sort: OfficialSortKey): UserList[] {
  const copy = [...lists];
  if (sort === 'newest') return copy.sort(sortByListDateDesc);
  if (sort === 'oldest') return copy.sort((a, b) => -sortByListDateDesc(a, b));
  if (sort === 'az') return copy.sort((a, b) => a.name.trim().localeCompare(b.name.trim()));
  return copy.sort((a, b) => b.name.trim().localeCompare(a.name.trim()));
}

export type PrimaryTagGroup = {
  tag: string;
  familyId: OfficialFamilyId;
  count: number;
  color: string;
};

/**
 * Builds the browsable family -> tag menu using strictly primary tags (`officialTag[0]`) as the
 * options (keeping secondary noise tags out of the menu), while counting every list that matches
 * each tag via `matchesOfficialTag` so counts match what selecting that category returns.
 */
export function buildFamilyTagGroups(
  allLists: UserList[]
): Record<OfficialFamilyId, PrimaryTagGroup[]> {
  const entries = new Map<string, { tag: string; count: number; color: string }>();

  // Pass 1: discover menu options strictly from primary tags (`officialTag[0]`).
  for (const list of allLists) {
    const tag = primaryTagOf(list);
    const key = tag.toLowerCase();
    if (!entries.has(key)) {
      const guide = getOfficialCategoryByTag(tag);
      entries.set(key, {
        tag,
        count: 0,
        color: guide?.color ?? list.colorHex ?? '#4A5568',
      });
    }
  }

  // Pass 2: count every list that matches each discovered tag (primary or secondary, deduped per list).
  const uncategorizedKey = UNCATEGORIZED_TAG.toLowerCase();
  for (const list of allLists) {
    const tags = list.officialTag ?? [];
    const seenKeys = new Set<string>();
    for (const raw of tags) {
      const key = raw.trim().toLowerCase();
      if (key) seenKeys.add(key);
    }
    if (seenKeys.size === 0) {
      const entry = entries.get(uncategorizedKey);
      if (entry) entry.count += 1;
      continue;
    }
    for (const key of seenKeys) {
      const entry = entries.get(key);
      if (entry) entry.count += 1;
    }
  }

  const byFamily: Record<OfficialFamilyId, PrimaryTagGroup[]> = {
    events: [],
    daily: [],
    collections: [],
    games: [],
    nc: [],
    other: [],
  };

  for (const entry of entries.values()) {
    const familyId = familyOfTag(entry.tag);
    byFamily[familyId].push({
      tag: entry.tag,
      familyId,
      count: entry.count,
      color: entry.color,
    });
  }

  // Keep configured order inside each family; unknown tags in `other` sort by count desc then name.
  for (const fam of OFFICIAL_FAMILIES) {
    const order = new Map(fam.tags.map((t, i) => [t.toLowerCase(), i]));
    byFamily[fam.id].sort((a, b) => {
      const ia = order.get(a.tag.toLowerCase());
      const ib = order.get(b.tag.toLowerCase());
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return b.count - a.count || a.tag.localeCompare(b.tag);
    });
  }

  return byFamily;
}

/**
 * Returns every list that belongs to an official category guide (matching either `category.tags`
 * or `category.lists`, mirroring `loadOfficialCategoryLists`).
 */
export function filterListsForCategory(
  allLists: UserList[],
  category: OfficialCategoryConfig
): UserList[] {
  const lowerTags = new Set(category.tags.map((t) => t.toLowerCase()));
  return allLists.filter(
    (l) =>
      (l.officialTag ?? []).some((t) => lowerTags.has(t.trim().toLowerCase())) ||
      (category.lists ? matches(l, category.lists) : false)
  );
}

/** Counts every list that belongs to an official category guide (`category.tags` or `category.lists`). */
export function countListsInCategory(
  allLists: UserList[],
  category: OfficialCategoryConfig
): number {
  const lowerTags = new Set(category.tags.map((t) => t.toLowerCase()));
  let count = 0;
  for (const l of allLists) {
    if (
      (l.officialTag ?? []).some((t) => lowerTags.has(t.trim().toLowerCase())) ||
      (category.lists ? matches(l, category.lists) : false)
    ) {
      count += 1;
    }
  }
  return count;
}

export type ResolvedFeaturedEvent = {
  event: FeaturedEventConfig;
  lists: UserList[];
};

/**
 * Synchronously resolves the active flagship featured event and its ordered lists from `allLists`
 * without waiting on Umami pageviews. Uses the category's configured `editionOrder` when
 * `categorySlug` + `year` are set, or `slugs` / `tags` otherwise.
 */
export function resolveFeaturedEventFromLists(
  allLists: UserList[],
  todayYmd: string,
  events: readonly FeaturedEventConfig[] = FEATURED_EVENTS
): ResolvedFeaturedEvent | null {
  const event = getActiveFeaturedEvent(todayYmd, events);
  if (!event) return null;

  if (event.categorySlug && event.year) {
    const category = getOfficialCategory(event.categorySlug);
    if (!category) return null;
    const catLists = filterListsForCategory(allLists, category);
    const resolved = resolveCategory(category, catLists);
    if (resolved.type !== 'editions') return null;
    const edition =
      resolved.latest?.year === event.year
        ? resolved.latest
        : resolved.past.find((e) => e.year === event.year);
    if (!edition || !edition.lists.length) return null;
    return { event, lists: edition.lists };
  }

  const lowerSlugs = event.slugs?.map((s) => s.toLowerCase()) ?? [];
  const lowerTags = new Set(event.tags?.map((t) => t.toLowerCase()) ?? []);
  const matched = allLists.filter((l) => {
    const slug = (l.slug ?? '').toLowerCase();
    if (lowerSlugs.length && slug && lowerSlugs.includes(slug)) return true;
    if (
      lowerTags.size &&
      (l.officialTag ?? []).some((t) => lowerTags.has(t.trim().toLowerCase()))
    ) {
      return true;
    }
    return false;
  });
  if (!matched.length) return null;

  const ordered = lowerSlugs.length
    ? [...matched].sort((a, b) => {
        const ia = lowerSlugs.indexOf((a.slug ?? '').toLowerCase());
        const ib = lowerSlugs.indexOf((b.slug ?? '').toLowerCase());
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return sortByListDateDesc(a, b);
      })
    : [...matched].sort(sortByListDateDesc);

  return { event, lists: ordered };
}

// ---------- Secondary active events ("Happening now" / "Also happening now") ----------

const DAY_MS = 86_400_000;
const MAX_SECONDARY_EVENT_DAYS = 90;

const NON_EVENT_PRIMARY_TAGS = new Set([
  'retired',
  'quest log',
  'quests',
  'dailies',
  'places',
  'stamps',
  'battledome',
  'wonderclaw',
  'shenanigifts',
]);

function toYmd(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : null;
}

function ymdDiffDays(startYmd: string, endYmd: string): number {
  return Math.round((Date.parse(endYmd) - Date.parse(startYmd)) / DAY_MS);
}

/**
 * Secondary ongoing events (strictly no grace period — grace applies only to the flagship event):
 * must have BOTH `seriesStart` and `seriesEnd`, active on `todayYmd`, duration <= 90 days,
 * primary tag not in non-event categories, and not already included in `excludeIds`.
 */
export function getSecondaryActiveEvents(
  allLists: UserList[],
  todayYmd: string,
  excludeIds: ReadonlySet<number> = new Set()
): UserList[] {
  return allLists
    .filter((list) => {
      if (excludeIds.has(list.internal_id)) return false;
      const start = toYmd(list.seriesStart);
      const end = toYmd(list.seriesEnd);
      if (!start || !end) return false;
      if (start > todayYmd || end < todayYmd) return false;
      if (ymdDiffDays(start, end) > MAX_SECONDARY_EVENT_DAYS) return false;
      return !NON_EVENT_PRIMARY_TAGS.has(primaryTagOf(list).toLowerCase());
    })
    .sort(sortByListDateDesc);
}

// ---------- Pre-normalized fast search index ----------

export function normalizeSearchText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export type OfficialSearchEntry = {
  list: UserList;
  normName: string;
  normText: string;
};

/** Build once when `allLists` arrives; pre-sorted newest-first for zero-cost tie-breaking. */
export function buildOfficialSearchIndex(allLists: UserList[]): OfficialSearchEntry[] {
  return [...allLists].sort(sortByListDateDesc).map((list) => ({
    list,
    normName: normalizeSearchText(list.name),
    normText: normalizeSearchText(`${list.name} ${primaryTagOf(list)} ${list.description ?? ''}`),
  }));
}

/** Matches all words against pre-normalized text; title matches come first, preserving newest-first order. */
export function searchOfficialLists(index: OfficialSearchEntry[], query: string): UserList[] {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const titleMatches: UserList[] = [];
  const otherMatches: UserList[] = [];

  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    let matchesAll = true;
    for (let w = 0; w < words.length; w++) {
      if (!entry.normText.includes(words[w])) {
        matchesAll = false;
        break;
      }
    }
    if (!matchesAll) continue;

    let allInName = true;
    for (let w = 0; w < words.length; w++) {
      if (!entry.normName.includes(words[w])) {
        allInName = false;
        break;
      }
    }
    if (allInName) titleMatches.push(entry.list);
    else otherMatches.push(entry.list);
  }

  return [...titleMatches, ...otherMatches];
}

// ---------- Official category guides (evergreen vs annual events) ----------

const EVERGREEN_GUIDE_ORDER = ['dailies', 'quest-log', 'stamps', 'battledome'];
const EVENT_GUIDE_ORDER = [
  'winter-starlight-celebration',
  'altador-cup',
  'festival-of-neggs',
  'neopets-anniversary',
];

const allCategoryList = Object.values(officialCategories);

export const EVERGREEN_GUIDES: OfficialCategoryConfig[] = allCategoryList
  .filter((c) => c.layout.type !== 'editions')
  .sort((a, b) => {
    const ia = EVERGREEN_GUIDE_ORDER.indexOf(a.slug);
    const ib = EVERGREEN_GUIDE_ORDER.indexOf(b.slug);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

export const EVENT_GUIDES: OfficialCategoryConfig[] = allCategoryList
  .filter((c) => c.layout.type === 'editions')
  .sort((a, b) => {
    const ia = EVENT_GUIDE_ORDER.indexOf(a.slug);
    const ib = EVENT_GUIDE_ORDER.indexOf(b.slug);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

export function findMatchingGuides(query: string): OfficialCategoryConfig[] {
  const q = normalizeSearchText(query).trim();
  if (q.length < 2) return [];
  return allCategoryList
    .filter(
      (c) =>
        normalizeSearchText(c.name).includes(q) ||
        c.tags.some((t) => normalizeSearchText(t).includes(q))
    )
    .slice(0, 2);
}

// ---------- Small color helpers (cached) ----------

const accentCache = new Map<string, { rgb: string; readable: string; ring: string }>();

export function getGuideColors(hex: string) {
  const cached = accentCache.get(hex);
  if (cached) return cached;

  let c: ReturnType<typeof Color>;
  try {
    c = Color(hex);
  } catch {
    c = Color('#4A5568');
  }
  const [r, g, b] = c.rgb().round().array();
  let readable = c;
  if (readable.contrast(Color('#1A202C')) < 4.5) {
    for (let i = 0; i < 8; i++) {
      readable = readable.mix(Color('#FFFFFF'), 0.14);
      if (readable.contrast(Color('#1A202C')) >= 4.5) break;
    }
  }

  const entry = {
    rgb: `${r}, ${g}, ${b}`,
    readable: readable.hex(),
    ring: `rgba(${r}, ${g}, ${b}, 0.5)`,
  };
  accentCache.set(hex, entry);
  return entry;
}
