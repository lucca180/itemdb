export type RestockerType = 'bighits' | 'honest' | 'sniper' | 'marathoner' | 'loyal' | 'explorer';

export const RESTOCKER_TYPES: RestockerType[] = [
  'bighits',
  'honest',
  'sniper',
  'marathoner',
  'loyal',
  'explorer',
];

export type ReviewItem = {
  name: string;
  image: string;
  price: number;
};

export type RestockReviewData = {
  year: number;
  username: string;
  /** ISO dates (NST) the review covers, inclusive. */
  periodStart: string;
  periodEnd: string;
  hours: number;
  sessions: number;
  shops: number;
  refreshes: number;
  /** Most visited shops by time, the first one is the shop of the year. */
  topShops: { id: number; hours: number }[];
  /** Share of the total time spent at the shop of the year (0-1). */
  topShopShare: number;
  favorite: { item: ReviewItem; count: number };
  /** Most valuable purchases, price at the time of the purchase. */
  topBought: ReviewItem[];
  totalBoughtValue: number;
  /** Fastest buy after the restock; null without a buy with a trusted restock time (no slide). */
  fastest: { item: ReviewItem; shopId: number; seconds: number } | null;
  avgReactionSeconds: number;
  /** Priciest item that sold out on the user; null when nothing did. Price 0 = no price known. */
  biggestLoss: ReviewItem | null;
  lostCount: number;
  lostValue: number;
  /** Average active time per session, idle gaps left out. */
  avgSessionMinutes: number;
  /** Share of priced buys with 100k NP+ profit (0-1). */
  bigHitShare: number;
  /** Share of priced buys with less than 10k NP profit (0-1). */
  smallProfitShare: number;
  /** Profit level per day (0 = no restock, 1-4 = quartiles of the day profit), periodStart to periodEnd. */
  daily: number[];
  /** Day with the highest estimated profit (NP); null when no day had a profit. */
  bestDay: { date: string; value: number } | null;
  /** Share of the community this user beats (0-100). */
  percentiles: { reaction: number; hours: number; shops: number };
  communitySize: number;
  /**
   * Percentile (0-100) of the user in the community for the criterion of each type (ties count
   * half); the type is the highest one, ties broken by the order of RESTOCKER_TYPES. Loyal and
   * explorer compare only with the users in the same quartile of sessions, since both follow the
   * volume. Big Hits and Honest Work are left out below 20 priced buys.
   */
  typeScores: Partial<Record<RestockerType, number>>;
  type: RestockerType;
};

/** The scored types, the user's type first and the others from the highest score. */
export const getTypeRanking = ({ type, typeScores }: RestockReviewData) => {
  const others = RESTOCKER_TYPES.filter((other) => other !== type && typeScores[other] != null)
    .map((other) => [other, typeScores[other]!] as const)
    .sort((a, b) => b[1] - a[1]);

  return [[type, typeScores[type] ?? 0] as const, ...others];
};

export type CommunityMetric = keyof RestockReviewData['percentiles'];

/** Below this percentile the community slide doesn't highlight a number. */
export const HIGHLIGHT_MIN_PERCENTILE = 50;

/**
 * The community metric where the user did best, so the slide and the story lead with it.
 * Ties go to reaction, then hours, then shops. `null` when even the best is below the median.
 */
export const getBestPercentile = (percentiles: RestockReviewData['percentiles']) => {
  const metrics: CommunityMetric[] = ['reaction', 'hours', 'shops'];
  const metric = metrics.reduce((best, next) =>
    percentiles[next] > percentiles[best] ? next : best
  );
  const pct = percentiles[metric];

  return pct >= HIGHLIGHT_MIN_PERCENTILE ? { metric, pct } : null;
};

/** Longest run of consecutive active days, as indexes into `daily`. */
export const getLongestStreak = (daily: number[]) => {
  let run = 0;
  let runStart = 0;
  let best = { length: 0, start: 0, end: 0 };

  daily.forEach((level, i) => {
    if (!level) {
      run = 0;
      return;
    }

    if (!run) runStart = i;
    run++;
    if (run > best.length) best = { length: run, start: runStart, end: i };
  });

  return best;
};

/** ISO date of the n-th day after `start`. */
export const addDaysIso = (start: string, days: number) =>
  new Date(Date.parse(start) + days * 86400000).toISOString().slice(0, 10);
