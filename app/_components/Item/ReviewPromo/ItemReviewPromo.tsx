import { getTranslations } from 'next-intl/server';
import { GENERAL_REVIEW } from '@components/Hubs/RestockReview/generalData';
import { REVIEW_YEAR } from '@components/Hubs/RestockReview/reviewLandingShared';
import { getCachedNowUntil } from '@utils/getCachedNow';
import { TEASER_LAUNCH_AT_MS, TEASER_REVEAL_AT_MS, getTeaserHref } from '@utils/homeTeaser';
import {
  ItemReviewPromoCard,
  type ItemReviewPromoStamp,
} from '@app/_components/Item/ReviewPromo/ItemReviewPromoCard';

const ITEM_REVIEW_PROMO_TRANSITIONS = [TEASER_REVEAL_AT_MS, TEASER_LAUNCH_AT_MS];

const PROMO_STAMPS: ItemReviewPromoStamp[] = GENERAL_REVIEW.introItems
  .slice(0, 3)
  .map((item) => ({ name: item.name, image: item.image }));

/**
 * Cached Server Component for the compact itemdb Review 2026 Mini Ticket at the top of the
 * ItemPage right sidebar. Appears from the Phase 2 reveal (Dec 11 14:00 BRT) with a live
 * countdown and flips to the Live state automatically at launch (Dec 15 14:00 BRT).
 */
export async function ItemReviewPromo() {
  const nowMs = await getCachedNowUntil(ITEM_REVIEW_PROMO_TRANSITIONS);
  if (nowMs < TEASER_REVEAL_AT_MS) return null;

  const t = await getTranslations('ReviewLanding');

  return (
    <ItemReviewPromoCard
      year={REVIEW_YEAR}
      href={getTeaserHref()}
      initialNowMs={nowMs}
      launchAtMs={TEASER_LAUNCH_AT_MS}
      stamps={PROMO_STAMPS}
      labels={{
        eyebrowPrelaunch: t('item-promo-eyebrow-prelaunch', { year: REVIEW_YEAR }),
        eyebrowLive: t('item-promo-eyebrow-live', { year: REVIEW_YEAR }),
        headlinePrelaunch: t('item-promo-headline-prelaunch'),
        headlineLive: t('item-promo-headline-live'),
        ctaPrelaunch: t('item-promo-cta-prelaunch'),
        ctaLive: t('item-promo-cta-live'),
        dismiss: t('item-promo-dismiss'),
      }}
    />
  );
}
