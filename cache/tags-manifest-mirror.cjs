/**
 * Mirrors the Redis handler's revalidated tags into Next's per-process route cache tag state.
 *
 * Pages (ISR / static shells) use Next's built-in cache: shared disk + in-memory LRU per PM2
 * worker. Whether a stored page is stale is decided by the in-process `tagsManifest`
 * (`next/dist/server/lib/incremental-cache/tags-manifest.external.js`), which only
 * `revalidateTag()` in the same process updates. So a revalidation reached the page of the worker
 * that received it and no other: the rest only picked it up at their time-based `revalidate`.
 *
 * The Redis handler already keeps every revalidated tag in a map synced across workers (Redis
 * hash + pub/sub). Each value written there is copied into `tagsManifest` as it arrives, keeping
 * Next's semantics: `stale` = regenerate in the background, `expired` = the next request waits.
 *
 * Clocks: the handler stamps tags with `Date.now()`; Next stamps pages and reads "now" with
 * `performance.timeOrigin + performance.now()`, which drifts from `Date.now()` while a process
 * runs. Values are converted to the process clock with the current offset between the two.
 *
 * Cold start: the handler loads its map with an HSCAN in the background, and the route cache does
 * not wait for it. Requests in that first moment of a worker don't see older revalidations yet.
 *
 * `tagsManifest` is an internal module. test/tags-manifest-mirror.test.ts fails if a Next upgrade
 * moves or reshapes it; at runtime that only disables the mirror (logged once).
 */

/** @typedef {{ stale?: number, expired?: number }} TagManifestEntry */
/** @typedef {{ offset: number, now: number }} Clock */

/** @param {unknown} value */
const isTime = (value) => typeof value === 'number' && Number.isFinite(value);

/** @type {Map<string, TagManifestEntry> | undefined} */
let tagsManifest;
try {
  const loaded = require('next/dist/server/lib/incremental-cache/tags-manifest.external.js');
  if (loaded?.tagsManifest instanceof Map) tagsManifest = loaded.tagsManifest;
  else console.error('[tags-mirror] Next tagsManifest is not a Map, mirror disabled.');
} catch (error) {
  console.error('[tags-mirror] Next tags manifest not found, mirror disabled:', error);
}

/**
 * Offset from `Date.now()` to Next's clock, and Next's "now".
 *
 * @returns {Clock}
 */
function readClock() {
  const wall = Date.now();
  const now = performance.timeOrigin + performance.now();
  return { offset: now - wall, now };
}

/**
 * Same reading as the handler's `normalizeTagManifest` (including the legacy `last` / `pending`
 * fields): a bare number is an immediate expiration, an object carries `stale` and/or `expired`.
 * Times are converted to Next's clock; an expiration already past stays past (`<= now`), so
 * Next's `areTagsExpired` applies it right away.
 *
 * @param {unknown} stored
 * @param {Clock} clock
 * @returns {TagManifestEntry}
 */
function toManifestEntry(stored, { offset, now }) {
  const wallNow = now - offset;
  /** @param {number} value */
  const expiredAt = (value) => (value <= wallNow ? Math.min(value + offset, now) : value + offset);

  if (isTime(stored)) return { expired: expiredAt(/** @type {number} */ (stored)) };
  if (!stored || typeof stored !== 'object') return {};
  const record = /** @type {Record<string, unknown>} */ (stored);
  const stale = isTime(record.stale) ? record.stale : record.last;
  const expired = isTime(record.expired) ? record.expired : record.pending;
  /** @type {TagManifestEntry} */
  const entry = {};
  if (isTime(stale)) entry.stale = /** @type {number} */ (stale) + offset;
  if (isTime(expired)) entry.expired = expiredAt(/** @type {number} */ (expired));
  return entry;
}

/**
 * When the latest revalidation reflected in an entry happened: `stale` is set at revalidation
 * time, and so is `expired` when it is already past (an immediate expiration).
 *
 * @param {TagManifestEntry | undefined} entry
 * @param {number} now
 */
function revalidatedAt(entry, now) {
  let at = -Infinity;
  if (isTime(entry?.stale)) at = /** @type {number} */ (entry?.stale);
  const expired = entry?.expired;
  if (isTime(expired) && /** @type {number} */ (expired) <= now) {
    at = Math.max(at, /** @type {number} */ (expired));
  }
  return at;
}

/**
 * Applies one stored value to a manifest. `stale` never moves back. `expired` follows the latest
 * revalidation, as in Next (a `'max'` one after an `expire: 0` one replaces the past expiration
 * with a future one), but a late value never overrides a newer one: the pub/sub echo of an older
 * write, an HSCAN of a hash that missed a write, or the slightly different timestamps the other
 * writers of this process (route cache, built-in `remote` handler) used.
 *
 * @param {string} tag
 * @param {unknown} stored
 * @param {Map<string, TagManifestEntry> | undefined} [manifest]
 * @param {Clock} [clock]
 */
function mirrorTag(tag, stored, manifest = tagsManifest, clock = readClock()) {
  if (!manifest) return;
  const incoming = toManifestEntry(stored, clock);
  if (incoming.stale === undefined && incoming.expired === undefined) return;

  const existing = manifest.get(tag);
  const next = { ...existing };
  if (incoming.stale !== undefined && !(isTime(next.stale) && next.stale >= incoming.stale)) {
    next.stale = incoming.stale;
  }
  if (
    incoming.expired !== undefined &&
    revalidatedAt(incoming, clock.now) >= revalidatedAt(existing, clock.now)
  ) {
    next.expired = incoming.expired;
  }
  if (next.stale === existing?.stale && next.expired === existing?.expired) return;
  manifest.set(tag, next);
}

const MIRRORED = Symbol.for('itemdb.tagsManifestMirror');

let hookErrorLogged = false;

/**
 * Hooks the handler's revalidated tags map (`revalidatedTagsMap.map`, a plain Map filled by the
 * initial HSCAN, pub/sub messages and local writes) and copies what it already holds.
 *
 * @param {unknown} handler RedisCacheComponentsHandler instance
 * @param {Map<string, TagManifestEntry> | undefined} [manifest]
 * @returns {boolean} whether the mirror is active
 */
function mirrorRevalidatedTags(handler, manifest = tagsManifest) {
  if (!(manifest instanceof Map)) {
    // A missing Next manifest was already logged at load.
    if (manifest !== undefined)
      console.error('[tags-mirror] Target is not a Map, mirror disabled.');
    return false;
  }
  const synced = /** @type {{ revalidatedTagsMap?: { map?: unknown } } | undefined} */ (handler)
    ?.revalidatedTagsMap;
  const map = synced?.map;
  if (!(map instanceof Map)) {
    console.error('[tags-mirror] Handler has no revalidatedTagsMap.map, mirror disabled.');
    return false;
  }
  const target =
    /** @type {Map<string, unknown> & { [MIRRORED]?: Set<Map<string, TagManifestEntry>> }} */ (map);
  if (target[MIRRORED]?.has(manifest)) return true;

  // Copy first: if it throws, nothing is hooked and the handler keeps working.
  try {
    const clock = readClock();
    for (const [tag, value] of target) mirrorTag(tag, value, manifest, clock);
  } catch (error) {
    console.error('[tags-mirror] Initial copy failed, mirror disabled:', error);
    return false;
  }

  if (!target[MIRRORED]) {
    /** @type {Set<Map<string, TagManifestEntry>>} */
    const manifests = new Set();
    target[MIRRORED] = manifests;
    const originalSet = target.set;
    /** @type {Map<string, unknown>['set']} */
    target.set = function set(key, value) {
      const result = originalSet.call(this, key, value);
      for (const each of manifests) {
        try {
          mirrorTag(key, value, each);
        } catch (error) {
          if (!hookErrorLogged) {
            hookErrorLogged = true;
            console.error('[tags-mirror] Failed to mirror tag (logged once):', key, error);
          }
        }
      }
      return result;
    };
  }
  target[MIRRORED].add(manifest);
  return true;
}

module.exports = { mirrorRevalidatedTags, mirrorTag, readClock, toManifestEntry };
