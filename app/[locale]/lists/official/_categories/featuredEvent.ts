/**
 * Single source of truth for the flagship seasonal event shown on both the Home page
 * and `/lists/official`.
 *
 * When `start <= todayNST <= end + graceDays` (default grace period: 3 days), both surfaces
 * display the event automatically and hide it once the window ends — no page edits required.
 */

export type FeaturedEventHomeVisual = {
  color: string;
  bgOpacity?: string;
  icon: string;
  bgImage: string;
  iconShadow?: string;
  titleShadow?: string;
  borderColor?: string;
  utmContent: string;
};

export type FeaturedEventConfig = {
  id: string;
  title: string;
  /** Inclusive NST calendar window (`YYYY-MM-DD`). */
  start: string;
  end: string;
  /** Extra days after `end` before hiding the card (defaults to 3). */
  graceDays?: number;
  /** Pulls lists from an `OfficialCategoryConfig` editions page for `year`. */
  categorySlug?: string;
  year?: number;
  /** Alternative list selection for events without a dedicated category page. */
  tags?: string[];
  slugs?: string[];
  /** Destination for "View event page" / Home card "View all". */
  href: string;
  /** Home banner visuals; omit to show the event only on `/lists/official`. */
  home?: FeaturedEventHomeVisual;
};

export const DEFAULT_FEATURED_GRACE_DAYS = 3;

const nstYmdFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Formats an instant (e.g. from `getCachedTodayNST()`) as a `YYYY-MM-DD` NST calendar date. */
export function nstMsToYmd(ms: number): string {
  return nstYmdFormat.format(new Date(ms));
}

/** Adds `days` calendar days to a `YYYY-MM-DD` date string (UTC date arithmetic). */
export function addYmdDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Scheduled flagship events. Keep newest first; the first entry matching `todayYmd` wins.
 * Add or update dates here to change the featured event on both Home and `/lists/official`.
 */
export const FEATURED_EVENTS: FeaturedEventConfig[] = [
  {
    id: 'winter-starlight-2026',
    title: 'Winter Starlight Celebration',
    start: '2026-12-01',
    end: '2027-01-03',
    graceDays: 3,
    categorySlug: 'winter-starlight-celebration',
    year: 2026,
    href: '/lists/official/winter-starlight-celebration',
    home: {
      color: '#54ACB4',
      bgOpacity: '0.4',
      icon: 'https://images.neopets.com/themes/h5/basic/images/advent-icon.png',
      bgImage: 'https://portal.neopets.com/images/lands/terror_mountain.png',
      iconShadow: '#54ACB4',
      titleShadow: '#54ACB4',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      utmContent: 'winter-lists',
    },
  },
];

/** Returns the active flagship event for `todayYmd` (`YYYY-MM-DD`, NST), including its grace period. */
export function getActiveFeaturedEvent(
  todayYmd: string,
  events: readonly FeaturedEventConfig[] = FEATURED_EVENTS
): FeaturedEventConfig | null {
  for (const event of events) {
    const grace = event.graceDays ?? DEFAULT_FEATURED_GRACE_DAYS;
    const effectiveEnd = addYmdDays(event.end, grace);
    if (todayYmd >= event.start && todayYmd <= effectiveEnd) {
      return event;
    }
  }
  return null;
}
