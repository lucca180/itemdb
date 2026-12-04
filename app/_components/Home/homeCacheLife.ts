/**
 * Home-only cache lifetimes, inline so the shared named profiles (`homeSection`, `homeSlow`,
 * `homeFast`), also used by lists, profiles and hubs, stay as they are.
 *
 * Every lifetime here caps the home shell: when it passes, the shell regenerates (in the
 * background until `expire`). On-demand tag revalidation reaches every worker since the tag
 * mirror (cache/tags-manifest-mirror.cjs), so tag-driven sections can live long.
 */

/**
 * Sections their writers revalidate by tag: latest items and the new-item count
 * (`processItemQueue`, mall sync), latest prices (price process, admin price flows).
 * Time only covers what tags miss, like items aging out of the 7-day new-item count.
 */
export const HOME_TAG_DRIVEN_LIFE = { stale: 300, revalidate: 60 * 60, expire: 24 * 60 * 60 };

/** Trending items, featured lists and event card lists: 5-day pageviews, slow to change. */
export const HOME_TRENDING_LIFE = { stale: 3600, revalidate: 3 * 60 * 60, expire: 24 * 60 * 60 };
