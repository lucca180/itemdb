import type { UserList } from '@types';

/**
 * Official list classification, the single source for the admin form, filters, breadcrumbs, pages
 * and badges:
 * - category (`official_category`): what the list is. One per list, from the closed list below.
 * - labels (`official_tag`, comma-separated): specializations, events it takes part in or other
 *   places where it fits. Created freely by admins; their order means nothing.
 *
 * Not to be confused with the guide pages in `app/[locale]/lists/official/_categories`.
 */
export const OFFICIAL_LIST_CATEGORIES = [
  'Events',
  'Quests',
  'Dailies',
  'Places',
  'Battledome',
  'Random Events',
  'Plots',
  'Games',
  'Collections',
  'NC Mall',
  'Merch',
  'Other',
] as const;

export type OfficialListCategory = (typeof OFFICIAL_LIST_CATEGORIES)[number];

type Classified = Pick<UserList, 'officialCategory' | 'officialTag'>;

export const isOfficialListCategory = (value: unknown): value is OfficialListCategory =>
  OFFICIAL_LIST_CATEGORIES.some((category) => category === value);

/** A prize pool that was replaced by another one. `Retired` is its old name. */
export const RETIRED_LABELS = ['Retired Pools', 'Retired'];

/** The first label the list has becomes its badge; without any, the badge is the category. */
const BADGE_LABELS = ['Wonderclaw', 'Shenanigifts', 'Dyeworks', 'NC Event'];

/** Category (when set) followed by the labels, without repeating it. */
export const officialNamesOf = ({ officialCategory, officialTag }: Classified): string[] => {
  const labels = officialTag ?? [];
  if (!officialCategory) return labels;
  return [
    officialCategory,
    ...labels.filter((label) => label.toLowerCase() !== officialCategory.toLowerCase()),
  ];
};

/** True when any of `names` is the category or a label of the list (case-insensitive). */
export const hasOfficialName = (list: Classified, ...names: string[]): boolean => {
  const wanted = names.map((name) => name.trim().toLowerCase());
  return officialNamesOf(list).some((name) => wanted.includes(name.toLowerCase()));
};

export const isNcOfficialList = (list: Classified) => hasOfficialName(list, 'NC Mall', 'NC Event');

export const isRetiredPool = (list: Classified) => hasOfficialName(list, ...RETIRED_LABELS);

export const getOfficialBadge = (list: Classified): string | null =>
  BADGE_LABELS.find((label) => hasOfficialName(list, label)) ??
  list.officialCategory ??
  list.officialTag[0] ??
  null;

// ---------- admin input ----------

/** Labels as saved in `official_tag`: trimmed, unique and without the category; null when empty. */
export const formatOfficialLabels = (
  value: string | string[] | null | undefined,
  category?: string | null
): string | null => {
  const seen = new Set<string>(category ? [category.toLowerCase()] : []);
  const labels = [value ?? []]
    .flat()
    .flatMap((part) => part.split(','))
    .map((label) => label.replace(/\s+/g, ' ').trim())
    .filter((label) => {
      const key = label.toLowerCase();
      if (!label || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return labels.length ? labels.join(',') : null;
};

/** Ignores case, punctuation, a year and a plural "s". */
const simplify = (label: string) =>
  label
    .toLowerCase()
    .replace(/\b(19|20)\d{2}\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/s$/, '');

const editDistance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, swap));
    }
    row = next;
  }
  return row[b.length];
};

/** Existing label that a new one probably misspells or repeats. */
export const findSimilarLabel = (label: string, known: string[]): string | null => {
  const wanted = simplify(label);
  if (wanted.length < 3) return null;
  const limit = wanted.length >= 8 ? 2 : 1;
  return known.find((name) => editDistance(simplify(name), wanted) <= limit) ?? null;
};
