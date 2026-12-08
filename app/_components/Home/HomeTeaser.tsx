import { HomeTeaserBar } from '@components/Home/HomeTeaserBar';
import { getCachedNowUntil } from '@utils/getCachedNow';
import { HOME_TEASER_TRANSITIONS, getHomeTeaserSnapshot } from '@utils/homeTeaser';

/**
 * Cached Server Component for the Home redacted countdown bar.
 * Revalidates on each scheduled reveal boundary and disappears at launch (Dec 15 14:00 BRT),
 * handing off to the header button.
 */
export async function HomeTeaser() {
  const nowMs = await getCachedNowUntil(HOME_TEASER_TRANSITIONS);
  const snapshot = getHomeTeaserSnapshot(nowMs);

  if (!snapshot) return null;

  return <HomeTeaserBar snapshot={snapshot} />;
}
