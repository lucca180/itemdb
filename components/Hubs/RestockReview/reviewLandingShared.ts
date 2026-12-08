import { GENERAL_REVIEW } from '@components/Hubs/RestockReview/generalData';
import type { RestockReviewData } from '@components/Hubs/RestockReview/mockData';
import { shopkeeperImage } from '@components/Hubs/RestockReview/reviewTheme';

export const REVIEW_YEAR = 2026;

/** Launch moment: Dec 15, 2026 at 17:00 UTC (14:00 BRT / 09:00 NST), same as the Home teaser launch. */
export const REVIEW_LAUNCH_AT_MS = Date.UTC(2026, 11, 15, 17, 0, 0);

export const REVIEW_TYPE_ART_STRIP = [
  'https://images.neopets.com/images/nigel_car.gif',
  'https://images.neopets.com/games/new_tradingcards/lg_stamp_jubilee_2006.gif',
  'https://images.neopets.com/games/clicktoplay/fg_805.gif',
  'https://images.neopets.com/images/beta/beta-exit.jpg',
];

export const REVIEW_RELIC_ITEMS = [
  GENERAL_REVIEW.auctions.top[0].item,
  GENERAL_REVIEW.mostViewed[0],
  GENERAL_REVIEW.openables[0].item,
];

export const DEFAULT_RESTOCK_SHOPKEEPER = shopkeeperImage(58);

/** Entrance of the landing stage: fades in while rising 14px, off when the user reduces motion. */
export const RISE_IN_ANIMATION = {
  animationName: 'fade-in, slide-from-bottom',
  animationDuration: '0.45s',
  animationTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
  animationFillMode: 'both',
  css: { '--slide-from-bottom-distance': '14px' },
  _motionReduce: { animation: 'none' },
} as const;

/** Safely parses a saved `RestockWrapped.sessionText` row for Review 2026. */
export function parseRestockReview(
  sessionText: string | null | undefined
): RestockReviewData | null {
  if (!sessionText) return null;
  try {
    const parsed = JSON.parse(sessionText) as Partial<RestockReviewData> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (
      typeof parsed.year !== 'number' ||
      typeof parsed.sessions !== 'number' ||
      !Array.isArray(parsed.topShops) ||
      !Array.isArray(parsed.topBought) ||
      typeof parsed.type !== 'string'
    ) {
      return null;
    }
    return parsed as RestockReviewData;
  } catch {
    return null;
  }
}
