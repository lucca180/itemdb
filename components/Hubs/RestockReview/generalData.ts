import generalReview2026 from '@app/[locale]/review/general-2026.json';
import { ReviewItem } from './mockData';

/**
 * Data for the "General" chapter of the Review: Neopia and itemdb in the year, the same for everyone.
 * The 2026 values live in app/[locale]/review/general-2026.json, written by the read-only script
 * scripts/review-2026-general/build.ts (see docs/restock-review-2026.md). It runs again from Dec 7
 * with the data that arrived up to the final cutoff, Dec 6.
 */

export type InflationCategory = 'books' | 'booktastic' | 'gourmet' | 'stamps' | 'questlog';

export type RankedItem = { item: ReviewItem; value: number; count?: number };

/** Bonus trivia after the personality quiz: shows the answer but doesn't count for the result. */
export type TriviaId = 'rise' | 'drop';

/** One trivia answer, with the price at the start and at the end of the year. */
export type TriviaOption = {
  item: ReviewItem;
  start: number;
  end: number;
};

export type Trivia = {
  id: TriviaId;
  /** The first option is always the right answer. */
  options: TriviaOption[];
  /** Display order (indexes into `options`), so the answer isn't always first. */
  order: number[];
};

export type NeopianType = 'speculator' | 'collector' | 'fashionista' | 'oldschool';

export const NEOPIAN_TYPES: NeopianType[] = ['speculator', 'collector', 'fashionista', 'oldschool'];

export type QuestionId =
  'free-hour' | 'trade-offer' | 'dream-item' | 'jackpot' | 'sdb' | 'quest-pool' | 'books';

/**
 * Symbol and fact of the year of each type on the result slide. "New" items follow the item page
 * "first seen" rule: item_id >= 85020, not PB, added in the year.
 */
export type NeopianTypesData = {
  /** An expensive item seen restocking by itemdb users (it may have restocked more times). */
  speculator: { item: ReviewItem; price: number; seen: number };
  /** New items in the "All Collectibles" list. */
  collector: { item: ReviewItem; albumItems: number };
  fashionista: { item: ReviewItem; nc: number; wearables: number; petStyles: number };
  oldschool: { item: ReviewItem; np: number; r101: number; noTrade: number };
};

export type GeneralReviewData = {
  year: number;
  /** ISO date the numbers go up to. */
  dataUntil: string;
  /** ISO date of the last day of data the final Review uses (the batch runs the day after). */
  finalCutoff: string;
  /** ISO date Umami starts recording page views. */
  viewsSince: string;
  totals: {
    priceUpdates: number;
    auctionsSeen: number;
    trades: number;
    searches: number;
    openings: number;
    listItems: number;
    lists: number;
    newAccounts: number;
  };
  /** Item pages with the most views since `viewsSince`, in order. The views stay private. */
  /** Item stamps on the opening slide, picked by hand (EDITORIAL in the script). */
  introItems: ReviewItem[];
  mostViewed: ReviewItem[];
  openables: RankedItem[];
  ncTraded: RankedItem[];
  /** Sold auctions: with a buyer, closed or under 30 minutes left. `value` is NP, `count` auctions. */
  auctions: {
    sold: number;
    np: number;
    items: number;
    top: RankedItem[];
    /** Auctions that hit 2,147,483,647 NP, the highest value possible, and their distinct items. */
    cappedCount: number;
    capped: ReviewItem[];
  };
  /** Median price change (%) of the official checklist items worth at least 1,000 NP. */
  inflation: { category: InflationCategory; typical: number; expensive: number }[];
  /**
   * Buyable (under 1M NP) / unbuyable border: NP items whose first price of the year (Jan-Mar)
   * and last one (Oct to the cutoff) sit on different sides of the `low`-`high` zone.
   */
  frontier: {
    low: number;
    high: number;
    /** NP items with a price in both windows. */
    items: number;
    toUnbuyable: number;
    toBuyable: number;
    unbuyableExamples: { item: ReviewItem; start: number; end: number }[];
    buyableExamples: { item: ReviewItem; start: number; end: number }[];
  };
  /** "All Collectibles" list: every page of the album. */
  stampAlbum: {
    items: number;
    /** Items with a price both on Jan 1st and now; start and end sum only these. */
    priced: number;
    unpriced: number;
    unpricedExample: ReviewItem;
    unpricedExampleAuction: number;
    start: number;
    end: number;
  };
  questLog: {
    /** Median price change of an item from the month before its pool to the last 3 weeks of it. */
    medianChange: number;
    entries: number;
    pools: number;
    /** Entries that didn't lose value. */
    notDropped: number;
    examples: { item: ReviewItem; start: number; end: number }[];
  };
  bookRush: {
    /** Day of the Neopets update that gave more prizes for reading. */
    updateDate: string;
    /** Books and examples use the prices this many days after the update. */
    days: number;
    books: number;
    examples: { item: ReviewItem; start: number; end: number }[];
    /**
     * Cost of buying every Book Award book that cost under 100k / under 1M on Oct 1, day by day
     * (NST) from Oct 1 to the cutoff.
     */
    collection: {
      books: { under100k: number; under1m: number };
      points: { date: string; under100k: number; under1m: number }[];
    };
  };
  trivia: Record<TriviaId, Trivia>;
  neopianTypes: NeopianTypesData;
};

/** Written by scripts/review-2026-general/build.ts; rerun it to refresh the numbers. */
export const GENERAL_REVIEW = generalReview2026 as GeneralReviewData;

/** Personality questions in the order they show up, with one option per type in display order. */
export const PERSONALITY_QUESTIONS: { id: QuestionId; options: NeopianType[] }[] = [
  { id: 'free-hour', options: ['speculator', 'fashionista', 'collector', 'oldschool'] },
  { id: 'trade-offer', options: ['collector', 'speculator', 'oldschool', 'fashionista'] },
  { id: 'dream-item', options: ['fashionista', 'collector', 'oldschool', 'speculator'] },
  { id: 'jackpot', options: ['oldschool', 'speculator', 'fashionista', 'collector'] },
  { id: 'sdb', options: ['speculator', 'oldschool', 'collector', 'fashionista'] },
  { id: 'quest-pool', options: ['collector', 'fashionista', 'speculator', 'oldschool'] },
  { id: 'books', options: ['oldschool', 'speculator', 'fashionista', 'collector'] },
];

export const TRIVIA_ORDER: TriviaId[] = ['rise', 'drop'];

export type PersonalityAnswers = Partial<Record<QuestionId, NeopianType>>;

/**
 * The type picked the most; on a tie, the tied type picked in the latest question wins. Null (the
 * generic result) unless every question was answered.
 */
export const getNeopianType = (answers: PersonalityAnswers): NeopianType | null => {
  const picks = PERSONALITY_QUESTIONS.map(({ id }) => answers[id]);
  if (picks.some((pick) => !pick)) return null;

  const counts = new Map<NeopianType, number>();
  picks.forEach((pick) => counts.set(pick!, (counts.get(pick!) ?? 0) + 1));
  const best = Math.max(...counts.values());

  return picks.findLast((pick) => counts.get(pick!) === best) ?? null;
};
