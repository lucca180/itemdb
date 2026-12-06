/* eslint-disable no-console */
/**
 * Deletes the Cache Components keys (Redis DB 2) of every build except the one in this
 * directory: entries and tag hashes of previous builds (`itemdb:cc:<oldBuildId>:…`) and keys
 * from before per-build prefixes (`itemdb:cc:[…` / `itemdb:cc:__cacheComponents_…`).
 *
 * Run from the app directory after the deploy switched traffic and stopped the previous build:
 *   node scripts/purge-old-cache-keys.cjs           # dry-run: counts only
 *   node scripts/purge-old-cache-keys.cjs --apply   # deletes (UNLINK, batches of 1000)
 *
 * Refuses to delete when the live build has no keys yet: that usually means the build ID read
 * here differs from the one the server uses, and deleting would only empty the cache.
 */
const path = require('node:path');
const Redis = require('ioredis');
const {
  KEY_PREFIX_BASE,
  getBuildId,
  getCacheKeyPrefix,
} = require('../cache/redis-cache-options.cjs');

const BATCH = 1_000;
const PAUSE_MS = 5;
const MAX_PASSES = 5;

const apply = process.argv.includes('--apply');

try {
  process.loadEnvFile(path.join(process.cwd(), '.env'));
} catch {
  // No .env: rely on the environment.
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {string} key */
function groupOf(key) {
  const rest = key.slice(KEY_PREFIX_BASE.length);
  if (rest.startsWith('[') || rest.startsWith('__')) return 'legacy (no build prefix)';
  return rest.split(':')[0];
}

/**
 * @param {Redis} redis
 * @param {(keys: string[]) => Promise<void>} onBatch
 */
async function scanAll(redis, onBatch) {
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', `${KEY_PREFIX_BASE}*`, 'COUNT', BATCH);
    cursor = next;
    if (keys.length) await onBatch(keys);
  } while (cursor !== '0');
}

async function main() {
  const buildId = getBuildId();
  const livePrefix = getCacheKeyPrefix(buildId);

  if (buildId === 'dev') {
    console.log('[purge-cache] No build ID (no .next/BUILD_ID nor BUILD_ID): skipping.');
    return;
  }
  if (!process.env.REDIS_HOST || !process.env.REDIS_PASSWORD) {
    console.log('[purge-cache] REDIS_HOST / REDIS_PASSWORD missing: skipping.');
    return;
  }

  const redis = new Redis({
    host: process.env.REDIS_HOST,
    port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD,
    db: 2,
    lazyConnect: true,
    maxRetriesPerRequest: 2,
  });
  await redis.connect();

  try {
    let live = 0;
    /** @type {Map<string, number>} */
    const old = new Map();
    await scanAll(redis, async (keys) => {
      for (const key of keys) {
        if (key.startsWith(livePrefix)) live++;
        else old.set(groupOf(key), (old.get(groupOf(key)) ?? 0) + 1);
      }
    });

    const oldTotal = [...old.values()].reduce((sum, n) => sum + n, 0);
    console.log(`[purge-cache] live prefix ${livePrefix}: ${live} keys`);
    console.log(`[purge-cache] other builds: ${oldTotal} keys`);
    for (const [group, count] of [...old].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${group}: ${count}`);
    }

    if (!apply) {
      console.log('[purge-cache] Dry-run: nothing deleted (pass --apply to delete).');
      return;
    }
    if (live === 0) {
      console.log('[purge-cache] Live build has no keys yet: refusing to delete.');
      return;
    }
    if (oldTotal === 0) return;

    // Deleting while scanning is safe in Redis (SCAN returns every key that exists for the whole
    // scan), but a pass costs little, so repeat until one finds nothing left.
    let deleted = 0;
    for (let pass = 1; pass <= MAX_PASSES; pass++) {
      let deletedInPass = 0;
      await scanAll(redis, async (keys) => {
        const doomed = keys.filter((key) => !key.startsWith(livePrefix));
        if (!doomed.length) return;
        deletedInPass += await redis.unlink(...doomed);
        await sleep(PAUSE_MS);
      });
      deleted += deletedInPass;
      if (deletedInPass === 0) break;
    }
    console.log(`[purge-cache] Deleted ${deleted} keys.`);
  } finally {
    redis.disconnect();
  }
}

main().catch((error) => {
  console.error('[purge-cache] Failed:', error);
  process.exit(1);
});
