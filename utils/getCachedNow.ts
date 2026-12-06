import { cacheLife } from 'next/cache';
import { getNSTDayStart, getNextNSTDayStart } from '@utils/utils';

const DAY_SECONDS = 24 * 60 * 60;

/**
 * Inline cacheLife that ends at `boundary` (ms): `revalidate` = time left, so the next read after
 * the boundary regenerates. `expire` keeps a day of slack: it stays above the 5-minute minimum
 * (shorter `expire` turns the entry into a dynamic hole and breaks Resume Data Cache warming)
 * and avoids blocking regenerations right after the boundary.
 */
export function cacheLifeUntil(boundary: number, now: number) {
  const revalidate = Math.max(1, Math.ceil((boundary - now) / 1000));
  cacheLife({ stale: 300, revalidate, expire: revalidate + DAY_SECONDS });
}

/** Wall-clock "now" shared across prerenders for the cache window. */
export async function getCachedNow() {
  'use cache';
  cacheLife('itemFast');
  return Date.now();
}

/**
 * Start of the current NST day (ms), cached until the next NST midnight. For checks that only
 * need the NST date: calendar-day differences, special days, NC Mall sales ending at 23:59 NST.
 * Not for relative times ("3 hours ago"): use `getCachedNow`.
 */
export async function getCachedTodayNST() {
  'use cache';
  const now = Date.now();
  cacheLifeUntil(getNextNSTDayStart(now), now);
  return getNSTDayStart(now);
}

/**
 * Wall-clock "now", cached until the first of `transitions` (ms) after it, or the next NST
 * midnight. Every `date > now` / `date <= now` check against those transitions gives the same
 * answer until then, so the value is exact for them and lives much longer than `getCachedNow`.
 * Pass the same sorted list everywhere the entry is read (it is part of the cache key).
 */
export async function getCachedNowUntil(transitions: number[]) {
  'use cache';
  const now = Date.now();
  const next = transitions.find((transition) => transition > now);
  cacheLifeUntil(Math.min(next ?? Infinity, getNextNSTDayStart(now)), now);
  return now;
}
