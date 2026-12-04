import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Node's own require, so this file shares module instances with the handler code under test
// (`tagsManifest` is a module-level Map: a second copy would make the test meaningless).
const require = createRequire(import.meta.url);

const TAGS_MANIFEST_MODULE = 'next/dist/server/lib/incremental-cache/tags-manifest.external.js';
const MIRRORED = Symbol.for('itemdb.tagsManifestMirror');

type Entry = { stale?: number; expired?: number };
type Clock = { offset: number; now: number };
type NextTagsManifest = {
  tagsManifest: Map<string, Entry>;
  areTagsExpired: (tags: string[], timestamp: number) => boolean;
  areTagsStale: (tags: string[], timestamp: number) => boolean;
};
type Mirror = {
  mirrorRevalidatedTags: (handler: unknown, manifest?: Map<string, Entry>) => boolean;
  mirrorTag: (tag: string, stored: unknown, manifest?: Map<string, Entry>, clock?: Clock) => void;
};

const next = require(TAGS_MANIFEST_MODULE) as NextTagsManifest;
const mirror = require('../../cache/tags-manifest-mirror.cjs') as Mirror;

const YEAR_MS = 60 * 60 * 24 * 365 * 1000;
/** Next's clock: what pages are stamped with and what `areTagsExpired` compares against. */
const nextNow = () => performance.timeOrigin + performance.now();

/** Tags this file writes into Next's shared manifest, removed at the end. */
const sharedTags = new Set<string>();
afterAll(() => {
  for (const tag of sharedTags) next.tagsManifest.delete(tag);
});
const shared = (tag: string) => {
  sharedTags.add(tag);
  return tag;
};

describe('Next tags manifest contract', () => {
  it('is a shared Map read by areTagsStale / areTagsExpired', () => {
    expect(next.tagsManifest).toBeInstanceOf(Map);
    const now = nextNow();
    next.tagsManifest.set(shared('contract-stale'), { stale: now, expired: now + YEAR_MS });
    next.tagsManifest.set(shared('contract-expired'), { expired: now });

    expect(next.areTagsStale(['contract-stale'], now - 1)).toBe(true);
    expect(next.areTagsStale(['contract-stale'], now + 1)).toBe(false);
    expect(next.areTagsExpired(['contract-stale'], now - 1)).toBe(false);
    expect(next.areTagsExpired(['contract-expired'], now - 1)).toBe(true);
    expect(next.areTagsExpired(['contract-expired'], now + 1)).toBe(false);
  });

  it('is the module the route cache and the app runtimes use', () => {
    const fsCache = readFileSync(
      require.resolve('next/dist/server/lib/incremental-cache/file-system-cache.js'),
      'utf8'
    );
    expect(fsCache).toContain('require("./tags-manifest.external")');

    // App pages are rendered by these bundles; they must load the manifest as an external module
    // (the same instance), not a bundled copy.
    for (const runtime of ['app-page-turbo.runtime.prod.js', 'app-page.runtime.prod.js']) {
      const source = readFileSync(
        require.resolve(`next/dist/compiled/next-server/${runtime}`),
        'utf8'
      );
      expect(source, runtime).toContain(`require("${TAGS_MANIFEST_MODULE}")`);
    }
  });
});

describe('mirrorTag', () => {
  it("converts the handler's Date.now() stamps to Next's clock", () => {
    const manifest = new Map<string, Entry>();
    // Next's clock is 500ms behind Date.now(): wall 10_500 = next 10_000.
    const clock = { offset: -500, now: 10_000 };
    mirror.mirrorTag('max', { stale: 10_400, expired: 10_400 + YEAR_MS }, manifest, clock);
    mirror.mirrorTag('immediate', 10_400, manifest, clock);

    expect(manifest.get('max')).toEqual({ stale: 9_900, expired: 9_900 + YEAR_MS });
    expect(manifest.get('immediate')).toEqual({ expired: 9_900 });
  });

  it("keeps an immediate expiration in the past of Next's clock", () => {
    const manifest = new Map<string, Entry>();
    // Next's clock is ahead: wall 10_000 = next 10_000.4; the write happened at wall 10_000.
    mirror.mirrorTag('t', 10_000, manifest, { offset: 0.4, now: 10_000.4 });
    expect(manifest.get('t')!.expired).toBeLessThanOrEqual(10_000.4);
  });

  it('reads the legacy last / pending fields', () => {
    const manifest = new Map<string, Entry>();
    mirror.mirrorTag('t', { last: 1_000, pending: 5_000 }, manifest, { offset: 0, now: 2_000 });
    expect(manifest.get('t')).toEqual({ stale: 1_000, expired: 5_000 });
  });

  it('ignores values it cannot read', () => {
    const manifest = new Map<string, Entry>();
    mirror.mirrorTag('t', 'garbage', manifest, { offset: 0, now: 2_000 });
    mirror.mirrorTag('t', { stale: 'x' }, manifest, { offset: 0, now: 2_000 });
    expect(manifest.has('t')).toBe(false);
  });

  describe('ordering', () => {
    const clock = { offset: 0, now: 2_000 };

    it("lets a newer 'max' revalidation replace an immediate expiration", () => {
      const manifest = new Map<string, Entry>([['t', { stale: 1_000, expired: 1_005 }]]);
      mirror.mirrorTag('t', { stale: 1_010, expired: 1_010 + YEAR_MS }, manifest, clock);
      expect(manifest.get('t')).toEqual({ stale: 1_010, expired: 1_010 + YEAR_MS });
    });

    it("doesn't let a late 'max' value undo a newer immediate expiration", () => {
      // 'max' at 1_000, then expire: 0 at 1_005, then the pub/sub echo of the 'max' write.
      const manifest = new Map<string, Entry>([['t', { stale: 1_000, expired: 1_005 }]]);
      mirror.mirrorTag('t', { stale: 1_000, expired: 1_000 + YEAR_MS }, manifest, clock);
      expect(manifest.get('t')).toEqual({ stale: 1_000, expired: 1_005 });
    });

    it("doesn't let a late immediate expiration undo a newer 'max' revalidation", () => {
      const manifest = new Map<string, Entry>([['t', { stale: 1_010, expired: 1_010 + YEAR_MS }]]);
      mirror.mirrorTag('t', 990, manifest, clock);
      expect(manifest.get('t')).toEqual({ stale: 1_010, expired: 1_010 + YEAR_MS });
    });

    it('never moves stale back', () => {
      const manifest = new Map<string, Entry>([['t', { stale: 1_500, expired: 1_500 + YEAR_MS }]]);
      mirror.mirrorTag('t', { stale: 1_400, expired: 1_400 + YEAR_MS }, manifest, clock);
      expect(manifest.get('t')).toEqual({ stale: 1_500, expired: 1_500 + YEAR_MS });
    });

    it("doesn't move an immediate expiration back (writers of the same process)", () => {
      // The route cache wrote 1_005; the handler's stamp converts to slightly earlier.
      const manifest = new Map<string, Entry>([['t', { expired: 1_005 }]]);
      mirror.mirrorTag('t', 1_004, manifest, clock);
      expect(manifest.get('t')).toEqual({ expired: 1_005 });
    });
  });
});

describe('mirrorRevalidatedTags', () => {
  const fakeHandler = (entries: [string, unknown][] = []) => ({
    revalidatedTagsMap: { map: new Map<string, unknown>(entries) },
  });

  it('mirrors into every manifest it is given', () => {
    const handler = fakeHandler([['a', 1]]);
    const first = new Map<string, Entry>();
    const second = new Map<string, Entry>();
    expect(mirror.mirrorRevalidatedTags(handler, first)).toBe(true);
    expect(mirror.mirrorRevalidatedTags(handler, second)).toBe(true);
    handler.revalidatedTagsMap.map.set('b', 2);

    for (const manifest of [first, second]) {
      expect([...manifest.keys()].sort()).toEqual(['a', 'b']);
    }
  });

  it('refuses a target that is not a Map', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(mirror.mirrorRevalidatedTags(fakeHandler(), {} as Map<string, Entry>)).toBe(false);
    expect(mirror.mirrorRevalidatedTags({}, new Map())).toBe(false);
    error.mockRestore();
  });

  it("doesn't break the handler's map when mirroring fails, and logs once", () => {
    class BrokenManifest extends Map<string, Entry> {
      override set(): this {
        throw new Error('broken');
      }
    }
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = fakeHandler();
    expect(mirror.mirrorRevalidatedTags(handler, new BrokenManifest())).toBe(true);

    handler.revalidatedTagsMap.map.set('a', 1);
    handler.revalidatedTagsMap.map.set('b', 2);

    expect(handler.revalidatedTagsMap.map.get('b')).toBe(2);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('disables itself when the initial copy fails', () => {
    class BrokenManifest extends Map<string, Entry> {
      override set(): this {
        throw new Error('broken');
      }
    }
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = fakeHandler([['a', 1]]);
    expect(mirror.mirrorRevalidatedTags(handler, new BrokenManifest())).toBe(false);
    expect(Object.getOwnPropertySymbols(handler.revalidatedTagsMap.map)).not.toContain(MIRRORED);
    error.mockRestore();
  });
});

describe('with the real Redis handler', () => {
  const previousPhase = process.env.NEXT_PHASE;
  let handler: any;

  beforeAll(() => {
    // The handler defers its Redis connection during a build: construct it without Redis.
    process.env.NEXT_PHASE = 'phase-production-build';
    const lib = require('@trieb.work/nextjs-turbo-redis-cache');
    handler = lib.getRedisCacheComponentsHandler({ keyPrefix: 'test:mirror:' });

    // Let updateTags() run its real write path against a stub client.
    handler.assertClientIsReady = async () => {};
    handler.isClientUnavailable = () => false;
    handler.revalidatedTagsMap.client = { hSet: async () => 1, publish: async () => 1 };
  });

  afterAll(() => {
    if (previousPhase === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = previousPhase;
  });

  // Runs first: nothing else may have hooked the singleton before the wrapper does.
  it('is installed by the cache handler wrapper', () => {
    const before = Date.now();
    handler.revalidatedTagsMap.map.set(shared('preloaded'), before);
    expect(handler.revalidatedTagsMap.map[MIRRORED]).toBeUndefined();

    const wrapper = require('../../cache/components-handler.cjs');
    expect(typeof wrapper.getExpiration).toBe('function');

    expect(handler.revalidatedTagsMap.map[MIRRORED]?.has(next.tagsManifest)).toBe(true);
    // Tags the handler already held are copied.
    expect(next.areTagsExpired(['preloaded'], nextNow() - 50)).toBe(true);
  });

  it("marks pages stale on a 'max' revalidation (background regeneration)", async () => {
    const pageRenderedAt = nextNow() - 1;
    await handler.updateTags([shared('home-latest-items')], { expire: YEAR_MS / 1000 });

    expect(next.areTagsStale(['home-latest-items'], pageRenderedAt)).toBe(true);
    expect(next.areTagsExpired(['home-latest-items'], pageRenderedAt)).toBe(false);
  });

  it('expires pages on an immediate revalidation (blocking regeneration)', async () => {
    const pageRenderedAt = nextNow() - 1;
    await handler.updateTags([shared('item-1-data')]);

    expect(next.areTagsExpired(['item-1-data'], pageRenderedAt)).toBe(true);
  });

  it('mirrors revalidations published by other workers', async () => {
    const synced = handler.revalidatedTagsMap;
    const listeners = new Map<string, (message: string) => Promise<void>>();
    await synced.setupPubSub({
      on: () => {},
      connect: async () => {},
      configGet: async () => ({ 'notify-keyspace-events': 'Exe' }),
      subscribe: async (channel: string, listener: (message: string) => Promise<void>) => {
        listeners.set(channel, listener);
      },
    });

    const pageRenderedAt = nextNow() - 1;
    const wall = Date.now();
    await listeners.get(synced.syncChannel)!(
      JSON.stringify({
        type: 'insert',
        key: shared('np-prices'),
        value: { stale: wall, expired: wall + YEAR_MS },
      })
    );

    expect(next.areTagsStale(['np-prices'], pageRenderedAt)).toBe(true);
  });

  it('keeps the tag when another worker deletes it from the synced map', async () => {
    const pageRenderedAt = nextNow() - 1;
    await handler.updateTags([shared('kept')]);
    handler.revalidatedTagsMap.map.delete('kept');
    expect(next.areTagsExpired(['kept'], pageRenderedAt)).toBe(true);
  });
});
