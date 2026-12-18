import type { SearchFilters } from '@types';

export type ListQuickFilterPreset = 'gourmet' | 'album' | 'book' | 'booktastic';

export const LIST_QUICK_FILTER_PRESETS: readonly ListQuickFilterPreset[] = [
  'gourmet',
  'album',
  'book',
  'booktastic',
];

export type ListQuickFilterCounts = {
  total: number;
  gourmet: number;
  album: number;
  book: number;
  booktastic: number;
};

/**
 * Per-preset item_iid lists sent from the server so toolbar quick filters run 100% client-side.
 * Redundant buckets (0 matches, 100% of the list, or `book` identical to `booktastic`) are
 * pruned to `[]` on the server before caching/serializing.
 */
export type ListQuickFilterData = {
  total: number;
  items: Record<ListQuickFilterPreset, number[]>;
};

export const EMPTY_LIST_QUICK_FILTER_COUNTS: ListQuickFilterCounts = {
  total: 0,
  gourmet: 0,
  album: 0,
  book: 0,
  booktastic: 0,
};

export const EMPTY_LIST_QUICK_FILTER_DATA: ListQuickFilterData = {
  total: 0,
  items: {
    gourmet: [],
    album: [],
    book: [],
    booktastic: [],
  },
};

export const LIST_QUICK_FILTER_META: Record<
  ListQuickFilterPreset,
  { colorPalette: string; shortLabelKey: string; fullLabelKey: string }
> = {
  gourmet: {
    colorPalette: 'orange',
    shortLabelKey: 'Lists.quick-filter-gourmet',
    fullLabelKey: 'Lists.quick-filter-gourmet-full',
  },
  album: {
    colorPalette: 'yellow',
    shortLabelKey: 'Lists.quick-filter-album',
    fullLabelKey: 'Lists.quick-filter-album-full',
  },
  book: {
    colorPalette: 'teal',
    shortLabelKey: 'Lists.quick-filter-book',
    fullLabelKey: 'Lists.quick-filter-book-full',
  },
  booktastic: {
    colorPalette: 'cyan',
    shortLabelKey: 'Lists.quick-filter-booktastic',
    fullLabelKey: 'Lists.quick-filter-booktastic-full',
  },
};

const QUICK_FILTER_TYPE_TOKENS = ['canEat', 'canRead', 'collectible'] as const;
const BOOKTASTIC_CATEGORY = 'Booktastic Book';

const isBooktastic = (category: string) =>
  category.toLowerCase() === BOOKTASTIC_CATEGORY.toLowerCase();

const PRESET_TYPE_TOKEN: Record<ListQuickFilterPreset, (typeof QUICK_FILTER_TYPE_TOKENS)[number]> =
  {
    gourmet: 'canEat',
    album: 'collectible',
    book: 'canRead',
    booktastic: 'canRead',
  };

/** Takes one preset's own values out of `SearchFilters`, leaving every other filter alone. */
export function removeQuickFilterPreset(
  current: SearchFilters,
  preset: ListQuickFilterPreset
): SearchFilters {
  return {
    ...current,
    type: current.type.filter((token) => token !== PRESET_TYPE_TOKEN[preset]),
    category:
      preset === 'booktastic'
        ? current.category.filter((cat) => !isBooktastic(cat))
        : current.category,
    rarity: preset === 'gourmet' ? ['', ''] : current.rarity,
  };
}

/**
 * Applies a single-select quick filter preset onto `SearchFilters`, clearing any previous
 * quick-filter tokens while preserving unrelated user filters (price, status, color, etc.).
 *
 * `queryBuilder.ts` joins special `type` flags with AND, so mutually exclusive collections
 * (e.g. gourmet + book) must be single-select rather than ORed in `type`.
 */
export function applyQuickFilterPreset(
  current: SearchFilters,
  preset: ListQuickFilterPreset | null
): SearchFilters {
  // Only the active preset's category/rarity go: the same values may be the user's own filters
  const active = detectActiveQuickFilterPreset(current);
  const cleaned = active ? removeQuickFilterPreset(current, active) : current;
  const base: SearchFilters = {
    ...cleaned,
    type: cleaned.type.filter(
      (token) => !(QUICK_FILTER_TYPE_TOKENS as readonly string[]).includes(token)
    ),
  };

  if (!preset) return base;

  switch (preset) {
    case 'gourmet':
      return {
        ...base,
        type: [...base.type, 'canEat'],
        rarity: ['90', '100'],
      };
    case 'album':
      return {
        ...base,
        type: [...base.type, 'collectible'],
      };
    case 'book':
      return {
        ...base,
        type: [...base.type, 'canRead'],
      };
    case 'booktastic':
      return {
        ...base,
        type: [...base.type, 'canRead'],
        // categories are ORed: another one would let other books in
        category: [...base.category.filter((cat) => cat.startsWith('!')), BOOKTASTIC_CATEGORY],
      };
  }
}

/** Detects which quick filter preset (if any) matches the current `SearchFilters`. */
export function detectActiveQuickFilterPreset(
  filters: SearchFilters
): ListQuickFilterPreset | null {
  const hasCanRead = filters.type.includes('canRead');
  const hasCanEat = filters.type.includes('canEat');
  const hasCollectible = filters.type.includes('collectible');
  // categories are ORed, so with another one picked the results are not only Booktastic books
  const pickedCategories = filters.category.filter((cat) => !cat.startsWith('!'));
  const hasBooktasticCat = pickedCategories.length === 1 && isBooktastic(pickedCategories[0]);
  const hasGourmetRarity = filters.rarity[0] === '90' && filters.rarity[1] === '100';

  if (hasCanRead && hasBooktasticCat && !hasCanEat && !hasCollectible) return 'booktastic';
  if (hasCanRead && !hasCanEat && !hasCollectible) return 'book';
  if (hasCollectible && !hasCanEat && !hasCanRead) return 'album';
  if (hasCanEat && hasGourmetRarity && !hasCanRead && !hasCollectible) return 'gourmet';

  return null;
}

/**
 * Returns the quick filter presets worth displaying for a list:
 * - Drops presets with 0 matches.
 * - Drops redundant presets that match 100% of the list (e.g. "Album" on a Stamp Album page).
 * - Drops `book` when every readable book in the list is already `booktastic` (avoids duplicate chips).
 */
export function getVisibleQuickFilterPresets(
  counts: ListQuickFilterCounts | null | undefined
): ListQuickFilterPreset[] {
  if (!counts || counts.total <= 1) return [];

  return LIST_QUICK_FILTER_PRESETS.filter((preset) => {
    const count = counts[preset];
    if (count <= 0 || count >= counts.total) return false;
    if (preset === 'book' && counts.booktastic === counts.book) return false;
    return true;
  });
}

/** Converts `ListQuickFilterData` (client-side ID buckets) into `ListQuickFilterCounts`. */
export function getQuickFilterCountsFromData(
  data: ListQuickFilterData | null | undefined
): ListQuickFilterCounts {
  if (!data) return EMPTY_LIST_QUICK_FILTER_COUNTS;
  return {
    total: data.total,
    gourmet: data.items.gourmet.length,
    album: data.items.album.length,
    book: data.items.book.length,
    booktastic: data.items.booktastic.length,
  };
}

/**
 * Prunes empty, redundant (100% of list), or duplicate (`book === booktastic`) buckets
 * before caching/serializing so homogeneous lists send 0 item IDs to the client.
 */
export function pruneListQuickFilterData(data: ListQuickFilterData): ListQuickFilterData {
  if (data.total <= 1) return EMPTY_LIST_QUICK_FILTER_DATA;

  const counts = getQuickFilterCountsFromData(data);
  const visible = new Set(getVisibleQuickFilterPresets(counts));

  return {
    total: data.total,
    items: {
      gourmet: visible.has('gourmet') ? data.items.gourmet : [],
      album: visible.has('album') ? data.items.album : [],
      book: visible.has('book') ? data.items.book : [],
      booktastic: visible.has('booktastic') ? data.items.booktastic : [],
    },
  };
}
