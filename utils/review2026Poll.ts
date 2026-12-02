export const REVIEW_2026_POLL_KEY = 'review2026:poll:auctions';

/** Keep the pre-launch poll hash for 90 days so Redis cleans it up automatically after the event. */
export const REVIEW_2026_POLL_TTL_SECONDS = 90 * 24 * 60 * 60;

/**
 * Top 3 auction-volume items of 2026 (from GENERAL_REVIEW.auctions.top), ordered so the #1 winner
 * isn't always first.
 */
export const REVIEW_2026_POLL_OPTIONS = [
  {
    id: 'cool-negg',
    name: 'Cool Negg',
    image: 'https://images.neopets.com/items/food_coolnegg.gif',
  },
  {
    id: 'seasonal-pea',
    name: 'Seasonal Attack Pea',
    image: 'https://images.neopets.com/items/seasonal_pea.gif',
  },
  {
    id: 'coffee-marshmallows',
    name: 'Coffee and Marshmallows',
    image: 'https://images.neopets.com/items/coffeandmarsh.gif',
  },
] as const;

export type Review2026PollOptionId = (typeof REVIEW_2026_POLL_OPTIONS)[number]['id'];

export type Review2026PollCounts = Record<Review2026PollOptionId, number>;

export type Review2026PollResponse = {
  counts: Review2026PollCounts;
  total: number;
};

const VALID_OPTION_SET = new Set<string>(REVIEW_2026_POLL_OPTIONS.map((o) => o.id));

export function isValidReview2026PollOption(value: unknown): value is Review2026PollOptionId {
  return typeof value === 'string' && VALID_OPTION_SET.has(value);
}

export function normalizePollCounts(
  raw: Record<string, string | number> | null | undefined
): Review2026PollResponse {
  const counts = {} as Review2026PollCounts;
  let total = 0;

  for (const option of REVIEW_2026_POLL_OPTIONS) {
    const parsed = Number(raw?.[option.id] ?? 0);
    const safe = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
    counts[option.id] = safe;
    total += safe;
  }

  return { counts, total };
}
