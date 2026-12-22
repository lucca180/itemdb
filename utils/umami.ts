import { getChangedFilterKeys } from '@utils/parseFilters';
import type { SearchFilters } from '@types';

// Umami loads with `lazyOnload`, so events fired right after page load may run before it exists.
const UMAMI_RETRY_MS = 500;
const UMAMI_MAX_RETRIES = 20;

/**
 * Tracks an Umami event, retrying for a few seconds while the tracker is still loading.
 * Never pass personal data (emails, usernames, tokens) in `data`.
 */
export function trackEventWhenReady(
  event: string,
  data?: Record<string, string | number | boolean>,
  retries = UMAMI_MAX_RETRIES
) {
  if (typeof window === 'undefined') return;
  if (window.umami) return void window.umami.track(event, data);
  if (retries > 0) setTimeout(() => trackEventWhenReady(event, data, retries - 1), UMAMI_RETRY_MS);
}

/**
 * Tracks an Umami event when the browser is idle, so it doesn't delay the paint after a click or a
 * key press. Never pass personal data (emails, usernames, tokens) in `data`.
 */
export function trackWhenIdle(event: string, data?: Record<string, string | number | boolean>) {
  const run = () => void window.umami?.track(event, data);

  if ('requestIdleCallback' in window) window.requestIdleCallback(run);
  else setTimeout(run, 0);
}

/**
 * What the omni search preview had for the typed query when the user left the modal: results on
 * screen, still loading (or failed), nothing found, or no preview (query too short or untouched).
 */
export type OmniPreview = 'shown' | 'loading' | 'empty' | 'none';

export type FiltersSource = 'search-sidebar' | 'search-modal' | 'list' | 'restock';

/**
 * Tracks an "Apply filters" click. Each changed filter is sent as its own property
 * (`{ source, category: true, price: true }`), so Umami counts the usage per filter.
 * Only the filter names are sent, never their values.
 */
export function trackFiltersApply(
  source: FiltersSource,
  applied: SearchFilters,
  next: SearchFilters
) {
  const changed = getChangedFilterKeys(next, applied).map((key) => [key, true]);
  window.umami?.track('search-filters-apply', { source, ...Object.fromEntries(changed) });
}
