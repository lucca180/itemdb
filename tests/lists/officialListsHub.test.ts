import { describe, expect, it } from 'vitest';
import type { UserList } from '@types';
import {
  addYmdDays,
  getActiveFeaturedEvent,
  type FeaturedEventConfig,
} from '@app/[locale]/lists/official/_categories/featuredEvent';
import {
  buildFamilyTagGroups,
  buildOfficialSearchIndex,
  countListsInCategory,
  EVERGREEN_GUIDES,
  EVENT_GUIDES,
  getSecondaryActiveEvents,
  matchesOfficialTag,
  primaryTagOf,
  resolveFeaturedEventFromLists,
  searchOfficialLists,
  sortOfficialLists,
  UNCATEGORIZED_TAG,
} from '@app/[locale]/lists/official/_components/officialListsData';
import { getOfficialCategory } from '@app/[locale]/lists/official/_categories';

let nextId = 1;
const makeList = (overrides: Partial<UserList> = {}): UserList =>
  ({
    internal_id: nextId++,
    name: `List ${nextId}`,
    description: null,
    slug: `list-${nextId}`,
    official: true,
    officialTag: [],
    colorHex: '#4A5568',
    coverURL: null,
    itemCount: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    seriesStart: null,
    seriesEnd: null,
    ...overrides,
  }) as unknown as UserList;

describe('featuredEvent', () => {
  const sampleEvents: FeaturedEventConfig[] = [
    {
      id: 'winter-2026',
      title: 'Winter Starlight Celebration',
      start: '2026-12-01',
      end: '2027-01-03',
      graceDays: 3,
      href: '/lists/official/winter-starlight-celebration',
    },
    {
      id: 'no-grace',
      title: 'Flash Event',
      start: '2026-05-01',
      end: '2026-05-05',
      graceDays: 0,
      href: '/lists/official',
    },
  ];

  it('adds calendar days cleanly across month and year boundaries', () => {
    expect(addYmdDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addYmdDays('2027-01-03', 3)).toBe('2027-01-06');
  });

  it('returns the featured event during its window and 3-day grace period, then hides it', () => {
    expect(getActiveFeaturedEvent('2026-11-30', sampleEvents)).toBeNull();
    expect(getActiveFeaturedEvent('2026-12-01', sampleEvents)?.id).toBe('winter-2026');
    expect(getActiveFeaturedEvent('2027-01-03', sampleEvents)?.id).toBe('winter-2026');
    // Grace period: Jan 4, 5, 6 still active
    expect(getActiveFeaturedEvent('2027-01-06', sampleEvents)?.id).toBe('winter-2026');
    // Day 4 after end: automatically hidden
    expect(getActiveFeaturedEvent('2027-01-07', sampleEvents)).toBeNull();
  });

  it('respects explicit graceDays: 0', () => {
    expect(getActiveFeaturedEvent('2026-05-05', sampleEvents)?.id).toBe('no-grace');
    expect(getActiveFeaturedEvent('2026-05-06', sampleEvents)).toBeNull();
  });
});

describe('primaryTagOf, matchesOfficialTag & buildFamilyTagGroups', () => {
  it('uses strictly officialTag[0] for primaryTagOf and matches any tag in matchesOfficialTag', () => {
    const battledome = makeList({ officialTag: ['Battledome', 'Arena'] });
    const uncategorized = makeList({ officialTag: [] });

    expect(primaryTagOf(battledome)).toBe('Battledome');
    expect(primaryTagOf(uncategorized)).toBe(UNCATEGORIZED_TAG);

    expect(matchesOfficialTag(battledome, 'battledome')).toBe(true);
    expect(matchesOfficialTag(battledome, 'Arena')).toBe(true);
    expect(matchesOfficialTag(battledome, 'Stamps')).toBe(false);
    expect(matchesOfficialTag(uncategorized, UNCATEGORIZED_TAG)).toBe(true);
    expect(matchesOfficialTag(battledome, UNCATEGORIZED_TAG)).toBe(false);
  });

  it('lists only primary tags as menu options while counting all lists matching each tag', () => {
    const lists = [
      makeList({ officialTag: ['Battledome', 'Arena'] }),
      makeList({ officialTag: ['NC Mall'] }),
      makeList({ officialTag: ['Wonderclaw', 'NC Mall'] }),
      makeList({ officialTag: ['Dailies', 'Winter Starlight Celebration'] }),
      makeList({ officialTag: ['Brand New Tag'] }),
      makeList({ officialTag: [] }),
    ];

    const groups = buildFamilyTagGroups(lists);
    const allTags = Object.values(groups)
      .flat()
      .map((g) => g.tag);

    // Secondary-only tags (`Arena`, `Winter Starlight Celebration`) stay out of the menu.
    expect(allTags).not.toContain('Arena');
    expect(allTags).not.toContain('Winter Starlight Celebration');

    expect(groups.daily.map((g) => g.tag)).toEqual(['Dailies', 'Battledome']);
    expect(groups.events).toEqual([]);
    expect(groups.nc.map((g) => [g.tag, g.count])).toEqual([
      ['NC Mall', 2],
      ['Wonderclaw', 1],
    ]);
    expect(groups.other.map((g) => g.tag)).toEqual([UNCATEGORIZED_TAG, 'Brand New Tag']);
  });
});

describe('resolveFeaturedEventFromLists', () => {
  const sampleEvents: FeaturedEventConfig[] = [
    {
      id: 'winter-2026',
      title: 'Winter Starlight Celebration 2026',
      start: '2026-12-01',
      end: '2027-01-03',
      graceDays: 3,
      href: '/lists/official/winter-starlight-celebration',
      categorySlug: 'winter-starlight-celebration',
      year: 2026,
    },
    {
      id: 'custom-event',
      title: 'Custom Slug Event',
      start: '2026-06-01',
      end: '2026-06-10',
      graceDays: 0,
      href: '/lists/official',
      slugs: ['second-list', 'first-list'],
    },
  ];

  it('resolves edition lists synchronously in category editionOrder and respects the grace period', () => {
    const lists = [
      makeList({
        internal_id: 202,
        slug: 'winter-starlight-celebration-2026-prize-shop',
        name: 'Winter Starlight Celebration 2026 Prize Shop',
        officialTag: ['Winter Starlight Celebration'],
        seriesStart: '2026-12-01T00:00:00.000Z',
        seriesEnd: '2027-01-03T00:00:00.000Z',
      }),
      makeList({
        internal_id: 201,
        slug: 'advent-calendar-2026',
        name: 'Advent Calendar 2026',
        officialTag: ['Advent Calendar'],
        seriesStart: '2026-12-01T00:00:00.000Z',
        seriesEnd: '2026-12-31T00:00:00.000Z',
      }),
      makeList({
        internal_id: 203,
        slug: 'advent-calendar-2025',
        name: 'Advent Calendar 2025',
        officialTag: ['Advent Calendar'],
        seriesStart: '2025-12-01T00:00:00.000Z',
        seriesEnd: '2025-12-31T00:00:00.000Z',
      }),
    ];

    const duringGrace = resolveFeaturedEventFromLists(lists, '2027-01-06', sampleEvents);
    expect(duringGrace?.event.id).toBe('winter-2026');
    expect(duringGrace?.lists.map((l) => l.internal_id)).toEqual([201, 202]);

    expect(resolveFeaturedEventFromLists(lists, '2027-01-07', sampleEvents)).toBeNull();
  });

  it('resolves slug-based events in configured slug order', () => {
    const lists = [
      makeList({ internal_id: 301, slug: 'first-list', name: 'First' }),
      makeList({ internal_id: 302, slug: 'second-list', name: 'Second' }),
    ];

    const resolved = resolveFeaturedEventFromLists(lists, '2026-06-05', sampleEvents);
    expect(resolved?.lists.map((l) => l.internal_id)).toEqual([302, 301]);
  });
});

describe('getSecondaryActiveEvents', () => {
  it('requires both start and end, no grace period, <= 90 days, and excludes non-events & flagship ids', () => {
    const flagship = makeList({
      internal_id: 100,
      name: 'Flagship List',
      officialTag: ['Advent Calendar'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2026-12-31T00:00:00.000Z',
    });
    const dacardia = makeList({
      internal_id: 101,
      name: 'Tales of Dacardia Dec',
      officialTag: ['Tales of Dacardia'],
      seriesStart: '2026-12-16T00:00:00.000Z',
      seriesEnd: '2027-01-03T00:00:00.000Z',
    });
    const noEnd = makeList({
      internal_id: 102,
      name: 'No End Event',
      officialTag: ['Faerie Fragments'],
      seriesStart: '2026-12-17T00:00:00.000Z',
      seriesEnd: null,
    });
    const endedYesterday = makeList({
      internal_id: 103,
      name: 'Ended Yesterday',
      officialTag: ['Tales of Dacardia'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2026-12-24T00:00:00.000Z',
    });
    const prizeShopYearLong = makeList({
      internal_id: 104,
      name: 'Year-long Prize Shop',
      officialTag: ['Faerie Festival'],
      seriesStart: '2026-09-20T00:00:00.000Z',
      seriesEnd: '2027-09-20T00:00:00.000Z',
    });
    const questLogPool = makeList({
      internal_id: 105,
      name: 'Weekly Pool',
      officialTag: ['Quest Log'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2027-01-15T00:00:00.000Z',
    });

    const active = getSecondaryActiveEvents(
      [flagship, dacardia, noEnd, endedYesterday, prizeShopYearLong, questLogPool],
      '2026-12-25',
      new Set([100])
    );

    expect(active.map((l) => l.internal_id)).toEqual([101]);
  });
});

describe('searchOfficialLists & sortOfficialLists', () => {
  const older = makeList({
    internal_id: 1,
    name: 'Beta List',
    description: 'Contains Café prizes',
    officialTag: ['Dailies'],
    createdAt: '2024-01-01T00:00:00.000Z',
  });
  const newer = makeList({
    internal_id: 2,
    name: 'Alpha Cafe',
    description: 'Other description',
    officialTag: ['Stamps'],
    createdAt: '2026-06-01T00:00:00.000Z',
  });

  it('matches accents insensitively and ranks title matches ahead of description matches', () => {
    const index = buildOfficialSearchIndex([older, newer]);
    const results = searchOfficialLists(index, 'cafe');
    expect(results.map((l) => l.internal_id)).toEqual([2, 1]);
  });

  it('sorts by newest, oldest, az, and za', () => {
    expect(sortOfficialLists([older, newer], 'newest').map((l) => l.internal_id)).toEqual([2, 1]);
    expect(sortOfficialLists([older, newer], 'oldest').map((l) => l.internal_id)).toEqual([1, 2]);
    expect(sortOfficialLists([older, newer], 'az').map((l) => l.internal_id)).toEqual([2, 1]);
    expect(sortOfficialLists([older, newer], 'za').map((l) => l.internal_id)).toEqual([1, 2]);
  });
});

describe('guide splits', () => {
  it('separates evergreen guides from seasonal edition guides without overlap', () => {
    const evergreenSlugs = EVERGREEN_GUIDES.map((g) => g.slug);
    const eventSlugs = EVENT_GUIDES.map((g) => g.slug);

    expect(evergreenSlugs).toEqual(['dailies', 'quest-log', 'stamps', 'battledome']);
    expect(eventSlugs).toContain('winter-starlight-celebration');
    for (const slug of evergreenSlugs) {
      expect(eventSlugs).not.toContain(slug);
    }
  });

  it('counts lists matching both category.tags and category.lists without double-counting', () => {
    const winter = getOfficialCategory('winter-starlight-celebration');
    expect(winter).not.toBeNull();
    const lists = [
      makeList({ slug: 'advent-calendar-2026', officialTag: ['Advent Calendar'] }),
      makeList({ slug: 'stocking-stufftacular-2026', officialTag: ['NC Event'] }),
      makeList({ slug: 'snowager', officialTag: ['Dailies'] }),
      makeList({ slug: 'unrelated', officialTag: ['Stamps'] }),
    ];

    expect(countListsInCategory(lists, winter!)).toBe(3);
  });
});
