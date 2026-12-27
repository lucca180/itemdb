import type { InsightsResponse, NCMallData, PetStyleAvailabilityData, UserList } from '@types';
import { isRetiredPool } from '@utils/list/officialTaxonomy';

export type TradeInsightRelease = NCMallData | UserList | PetStyleAvailabilityData;

/** Begin dates before this day are not reliable (tracking started around then). */
export const STUDIO_AVAILABILITY_BEGIN_CUTOFF = '2026-08-03';

export function isMallRelease(release: TradeInsightRelease): release is NCMallData {
  return 'saleBegin' in release;
}

export function isEventRelease(release: TradeInsightRelease): release is UserList {
  return 'name' in release && 'slug' in release;
}

export function isStudioAvailability(
  release: TradeInsightRelease
): release is PetStyleAvailabilityData {
  return 'style_id' in release && 'availableBegin' in release;
}

export function isBuyable(release: NCMallData, now: number) {
  return release.active && (!release.saleEnd || new Date(release.saleEnd).getTime() > now);
}

/**
 * Start date tied to the list item itself: its own series start or, on `itemAddition` lists,
 * when it was added (same rule as `resolveOfficialListMarkers`).
 */
export function getEventItemStart(release: UserList) {
  const item = release.itemInfo?.[0];
  if (item?.seriesStart) return item.seriesStart;
  if (release.seriesType === 'itemAddition') return item?.addedAt ?? null;
  return null;
}

function getEventWindow(release: UserList) {
  const item = release.itemInfo?.[0];
  return {
    seriesStart: getEventItemStart(release) || release.seriesStart,
    seriesEnd: item?.seriesEnd || release.seriesEnd,
  };
}

/** A retired pool is never active, even without an end date. */
export function isEventActive(release: UserList, now: number) {
  if (isRetiredPool(release)) return false;
  const { seriesStart, seriesEnd } = getEventWindow(release);

  return (
    !!seriesStart &&
    new Date(seriesStart).getTime() <= now &&
    (!seriesEnd || new Date(seriesEnd).getTime() > now)
  );
}

export function isStudioActive(avail: PetStyleAvailabilityData, now: number) {
  return !!avail.active && (!avail.availableEnd || new Date(avail.availableEnd).getTime() > now);
}

export function isStudioBeginDisplayable(availableBegin: string | null | undefined) {
  if (!availableBegin) return false;
  return new Date(availableBegin).getTime() >= new Date(STUDIO_AVAILABILITY_BEGIN_CUTOFF).getTime();
}

export function dateMax(...dates: Date[]) {
  return dates.reduce((max, date) => (date > max ? date : max), new Date(0));
}

function getReleaseSortDate(release: TradeInsightRelease) {
  if (isMallRelease(release)) return new Date(release.saleBegin ?? 0);
  if (isEventRelease(release)) return new Date(getEventWindow(release).seriesStart ?? 0);
  return new Date(release.availableBegin ?? release.availableEnd ?? 0);
}

function isReleaseActive(release: TradeInsightRelease, now: number) {
  if (isMallRelease(release)) return isBuyable(release, now);
  if (isEventRelease(release)) return isEventActive(release, now);
  return isStudioActive(release, now);
}

export function sortTradeInsightReleases(insights: InsightsResponse, now: number) {
  const arr: TradeInsightRelease[] = [
    ...insights.releases,
    ...insights.ncEvents,
    ...(insights.petStyleAvailability ?? []),
  ];

  return arr.sort((a, b) => {
    const aActive = isReleaseActive(a, now);
    const bActive = isReleaseActive(b, now);

    if (aActive && !bActive) return -1;
    if (bActive && !aActive) return 1;

    return getReleaseSortDate(b).getTime() - getReleaseSortDate(a).getTime();
  });
}

/**
 * Every instant where a trade insights check against `now` can flip: mall sale and discount ends,
 * event starts and ends, Styling Studio ends. Sorted and deduped, as the cache key of
 * `getCachedNowUntil`. Keep in sync with the checks above and `isMallDiscounted`.
 */
export function getTradeInsightTransitions(insights: InsightsResponse): number[] {
  const dates: (string | null | undefined)[] = [];
  for (const release of insights.releases) dates.push(release.saleEnd, release.discountEnd);
  for (const event of insights.ncEvents) {
    const { seriesStart, seriesEnd } = getEventWindow(event);
    dates.push(seriesStart, seriesEnd);
  }
  for (const avail of insights.petStyleAvailability ?? []) dates.push(avail.availableEnd);

  const times = dates
    .map((date) => (date ? new Date(date).getTime() : NaN))
    .filter((time) => Number.isFinite(time));
  return [...new Set(times)].sort((a, b) => a - b);
}
