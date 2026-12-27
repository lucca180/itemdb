import Color from 'color';
import type { UserList } from '@types';
import {
  hasOfficialName,
  OFFICIAL_LIST_CATEGORIES,
  officialNamesOf,
} from '@utils/list/officialTaxonomy';
import {
  getOfficialCategory,
  officialCategories,
  type OfficialCategoryConfig,
} from '@app/[locale]/lists/official/_categories';
import {
  FEATURED_EVENTS,
  getActiveFeaturedEvent,
  type FeaturedEventConfig,
} from '@app/[locale]/lists/official/_categories/featuredEvent';
import {
  isExcluded,
  matches,
  resolveCategory,
} from '@app/[locale]/lists/official/_categories/resolve';

/** Lists without a category. */
export const UNCATEGORIZED = 'Uncategorized';

/** In the order of the sort menu. */
export const OFFICIAL_SORT_KEYS = ['newest', 'updated', 'oldest', 'az', 'za'] as const;
export type OfficialSortKey = (typeof OFFICIAL_SORT_KEYS)[number];

/** `category` and `label` combine; `onlyCurrent` (happening now) replaces the category. */
export type OfficialFilter = {
  category: string | null;
  label: string | null;
  onlyCurrent: boolean;
};

export const NO_FILTER: OfficialFilter = { category: null, label: null, onlyCurrent: false };

/** One-click filters of the `All` tab, shown while nothing is selected. */
export const POPULAR_FILTERS: { name: string; filter: OfficialFilter }[] = [
  { name: 'Quest Log', filter: { ...NO_FILTER, category: 'Dailies', label: 'Quest Log' } },
  { name: 'Stamps', filter: { ...NO_FILTER, category: 'Collections', label: 'Stamps' } },
  { name: 'Battledome', filter: { ...NO_FILTER, category: 'Battledome' } },
  { name: 'Dailies', filter: { ...NO_FILTER, category: 'Dailies' } },
];

const FILTER_CATEGORIES: string[] = [...OFFICIAL_LIST_CATEGORIES, UNCATEGORIZED];

/** Only the list's own category counts, never its labels. */
export function isInCategory(list: UserList, category: string): boolean {
  return (list.officialCategory || UNCATEGORIZED) === category;
}

/** Only the labels count, never the category. */
export function matchesLabel(list: UserList, label: string): boolean {
  return (list.officialTag ?? []).some((name) => name.toLowerCase() === label.toLowerCase());
}

/** Lists of the selected category (or happening now), before the label narrows them down. */
export function filterPool(
  lists: UserList[],
  { category, onlyCurrent }: OfficialFilter,
  currentIds: ReadonlySet<number>
): UserList[] {
  if (onlyCurrent) return lists.filter((list) => currentIds.has(list.internal_id));
  return category ? lists.filter((list) => isInCategory(list, category)) : lists;
}

/** Drops a label that no list of the pool has. */
export function dropUselessLabel(filter: OfficialFilter, pool: UserList[]): OfficialFilter {
  const { label } = filter;
  if (!label || pool.some((list) => matchesLabel(list, label))) return filter;
  return { ...filter, label: null };
}

export type NameCount = { name: string; count: number };

/** Categories in their fixed order, without the empty ones. */
export function countCategories(lists: UserList[]): NameCount[] {
  return FILTER_CATEGORIES.map((name) => ({
    name,
    count: lists.filter((list) => isInCategory(list, name)).length,
  })).filter((entry) => entry.count > 0);
}

/** Labels in use, most used first. */
export function countLabels(lists: UserList[]): NameCount[] {
  const counts = new Map<string, NameCount>();
  for (const list of lists) {
    for (const name of list.officialTag ?? []) {
      const key = name.toLowerCase();
      const entry = counts.get(key) ?? { name, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Old tags that shared links may still use in `?cat=`. */
const RENAMED_TAGS: Record<string, string> = {
  retired: 'Retired Pools',
  plot: 'Plots',
  'other events': 'Events',
  'altador cup 2026': 'Altador Cup',
  'festival of neggs 2026': 'Festival of Neggs',
  'neopies 2026': 'Neopies',
};

/** `?cat=` takes a category or a label, in any casing. */
export function parseCatParam(cat: string | undefined, lists: UserList[]): OfficialFilter {
  const wanted = cat?.trim();
  if (!wanted || wanted.toLowerCase() === 'all') return NO_FILTER;

  const names = [wanted, RENAMED_TAGS[wanted.toLowerCase()]].filter(Boolean);
  const labels = countLabels(lists);
  for (const name of names) {
    const same = (other: string) => other.toLowerCase() === name.toLowerCase();
    const category = FILTER_CATEGORIES.find(same);
    if (category) return { ...NO_FILTER, category };
    const label = labels.find((entry) => same(entry.name))?.name;
    if (label) return { ...NO_FILTER, label };
  }
  return { ...NO_FILTER, label: wanted };
}

const OFFICIAL_TABS = ['featured', 'all', 'categories'] as const;
export type OfficialTab = (typeof OFFICIAL_TABS)[number];

/** Hub state kept in the URL, so links, reloads and the back button restore it. */
export type OfficialHubState = { filter: OfficialFilter; tab: OfficialTab };

/** `?cat=` value of the happening now filter. */
const HAPPENING_NOW = 'happening-now';

const isFiltered = ({ category, label, onlyCurrent }: OfficialFilter) =>
  !!category || !!label || onlyCurrent;

/** Tab of a URL without `?tab=`. */
const getDefaultTab = (filter: OfficialFilter): OfficialTab =>
  isFiltered(filter) ? 'all' : 'featured';

/** Reads `?cat=`, `?tag=` and `?tab=`. */
export function parseHubParams(
  params: Pick<URLSearchParams, 'get'>,
  lists: UserList[]
): OfficialHubState {
  const cat = params.get('cat') ?? undefined;
  const tag = params.get('tag')?.trim();
  let filter =
    cat === HAPPENING_NOW ? { ...NO_FILTER, onlyCurrent: true } : parseCatParam(cat, lists);
  if (tag) {
    const known = countLabels(lists).find(({ name }) => name.toLowerCase() === tag.toLowerCase());
    filter = { ...filter, label: known?.name ?? tag };
  }
  const tab = OFFICIAL_TABS.find((name) => name === params.get('tab')) ?? getDefaultTab(filter);
  return { filter, tab };
}

/** Query string of a hub state (without `?`), empty for the initial one. */
export function formatHubParams({ filter, tab }: OfficialHubState): string {
  const params = new URLSearchParams();
  const cat = filter.onlyCurrent ? HAPPENING_NOW : filter.category;
  if (cat) params.set('cat', cat);
  if (filter.label) params.set('tag', filter.label);
  if (tab !== getDefaultTab(filter)) params.set('tab', tab);
  return params.toString();
}

/** Series dates when set, otherwise `createdAt` (same rule as legacy `/lists/official`). */
export function getListDate(list: UserList): Date {
  return new Date(list.seriesStart ?? list.seriesEnd ?? list.createdAt);
}

export function sortByListDateDesc(a: UserList, b: UserList): number {
  return getListDate(b).getTime() - getListDate(a).getTime();
}

/** Sort used until the user picks one: filtered lists start from the last updated. */
export function getDefaultSort(filter: OfficialFilter): OfficialSortKey {
  return isFiltered(filter) ? 'updated' : 'newest';
}

export function sortOfficialLists(lists: UserList[], sort: OfficialSortKey): UserList[] {
  const copy = [...lists];
  if (sort === 'newest') return copy.sort(sortByListDateDesc);
  if (sort === 'updated') {
    return copy.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }
  if (sort === 'oldest') return copy.sort((a, b) => -sortByListDateDesc(a, b));
  if (sort === 'az') return copy.sort((a, b) => a.name.trim().localeCompare(b.name.trim()));
  return copy.sort((a, b) => b.name.trim().localeCompare(a.name.trim()));
}

/**
 * Returns every list that belongs to an official category guide (matching either `category.tags`
 * or `category.lists`, minus `category.exclude`, mirroring `loadOfficialCategoryLists`).
 */
export function filterListsForCategory(
  allLists: UserList[],
  category: OfficialCategoryConfig
): UserList[] {
  return allLists.filter(
    (l) =>
      (hasOfficialName(l, ...category.tags) || matches(l, category.lists)) &&
      !isExcluded(l, category)
  );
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
  const matched = allLists.filter((l) => {
    const slug = (l.slug ?? '').toLowerCase();
    if (lowerSlugs.length && slug && lowerSlugs.includes(slug)) return true;
    return hasOfficialName(l, ...(event.tags ?? []));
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

/** Categories whose dated lists count as happening now, besides the NC events (in NC Mall). */
const EVENT_CATEGORIES = ['Events', 'Games', 'Plots'];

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
 * category in `EVENT_CATEGORIES` or labeled `NC Event`, and not already included in `excludeIds`.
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
      return (
        EVENT_CATEGORIES.includes(list.officialCategory ?? '') || matchesLabel(list, 'NC Event')
      );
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
    normText: normalizeSearchText(
      `${list.name} ${officialNamesOf(list).join(' ')} ${list.description ?? ''}`
    ),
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
