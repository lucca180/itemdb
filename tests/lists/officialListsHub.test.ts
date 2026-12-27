import { describe, expect, it } from 'vitest';
import type { UserList } from '@types';
import {
  addYmdDays,
  getActiveFeaturedEvent,
  type FeaturedEventConfig,
} from '@app/[locale]/lists/official/_categories/featuredEvent';
import {
  buildOfficialSearchIndex,
  countCategories,
  countLabels,
  dropUselessLabel,
  EVERGREEN_GUIDES,
  EVENT_GUIDES,
  filterListsForCategory,
  filterPool,
  formatHubParams,
  getDefaultSort,
  getSecondaryActiveEvents,
  isInCategory,
  matchesLabel,
  NO_FILTER,
  parseCatParam,
  parseHubParams,
  POPULAR_FILTERS,
  resolveFeaturedEventFromLists,
  searchOfficialLists,
  sortOfficialLists,
  UNCATEGORIZED,
} from '@app/[locale]/lists/official/_components/officialListsData';
import { OFFICIAL_LIST_CATEGORIES } from '@utils/list/officialTaxonomy';
import { getOfficialCategory } from '@app/[locale]/lists/official/_categories';

let nextId = 1;
const makeList = (overrides: Partial<UserList> = {}): UserList =>
  ({
    internal_id: nextId++,
    name: `List ${nextId}`,
    description: null,
    slug: `list-${nextId}`,
    official: true,
    officialCategory: null,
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

describe('category and label filters', () => {
  const lists = [
    makeList({ officialCategory: 'NC Mall', officialTag: ['Wonderclaw'] }),
    makeList({ officialCategory: 'Games', officialTag: ['NC Mall', 'Wonderclaw'] }),
    makeList({ officialCategory: 'Quests', officialTag: ['Dailies', 'Quest Log'] }),
    makeList({ officialCategory: 'Dailies' }),
    makeList(),
  ];
  const withCategory = (category: string) => ({ ...NO_FILTER, category });

  it('counts only the lists of each category, in the fixed order, and skips the empty ones', () => {
    expect(countCategories(lists).map(({ name, count }) => [name, count])).toEqual([
      ['Quests', 1],
      ['Dailies', 1],
      ['Games', 1],
      ['NC Mall', 1],
      [UNCATEGORIZED, 1],
    ]);
  });

  it('counts labels from the most used', () => {
    expect(countLabels(lists)[0]).toEqual({ name: 'Wonderclaw', count: 2 });
    const mall = lists.filter((list) => isInCategory(list, 'NC Mall'));
    expect(countLabels(mall)).toEqual([{ name: 'Wonderclaw', count: 1 }]);
  });

  it('shows only the lists of the selected category, not the ones with it as a label', () => {
    const inCategory = (name: string) => filterPool(lists, withCategory(name), new Set());
    expect(inCategory('NC Mall')).toEqual([lists[0]]);
    expect(inCategory('Dailies')).toEqual([lists[3]]);
    expect(inCategory(UNCATEGORIZED)).toEqual([lists[4]]);
  });

  it('shows as many lists as the count next to each label, in every category', () => {
    // "Plots" and "Games" are both a category and a label.
    const mixed = [
      ...lists,
      makeList({ officialCategory: 'NC Mall', officialTag: ['Games', 'Plots'] }),
      makeList({ officialCategory: 'Plots', officialTag: ['Games'] }),
    ];
    const filters = [NO_FILTER, ...countCategories(mixed).map(({ name }) => withCategory(name))];

    for (const filter of filters) {
      const pool = filterPool(mixed, filter, new Set());
      for (const { name, count } of countLabels(pool)) {
        expect(pool.filter((list) => matchesLabel(list, name))).toHaveLength(count);
      }
    }
    expect(mixed.filter((list) => matchesLabel(list, 'plots'))).toEqual([mixed[5]]);
  });

  it('keeps the label in a new category, unless no list there has it', () => {
    const change = (category: string | null, label: string) => {
      const filter = { ...NO_FILTER, category, label };
      return dropUselessLabel(filter, filterPool(lists, filter, new Set())).label;
    };

    expect(change('NC Mall', 'Wonderclaw')).toBe('Wonderclaw');
    expect(change(null, 'Wonderclaw')).toBe('Wonderclaw');
    expect(change('Quests', 'Wonderclaw')).toBeNull();
    expect(change('Dailies', 'Dailies')).toBeNull();
  });

  it('takes the current events as the pool of happening now', () => {
    const current = { ...NO_FILTER, onlyCurrent: true };
    expect(filterPool(lists, current, new Set([lists[0].internal_id]))).toEqual([lists[0]]);
  });

  it('reads ?cat= as a category or a label, in any casing', () => {
    expect(parseCatParam('nc mall', lists)).toEqual({ ...NO_FILTER, category: 'NC Mall' });
    expect(parseCatParam('quest log', lists)).toEqual({ ...NO_FILTER, label: 'Quest Log' });
    expect(parseCatParam('Unknown', lists)).toEqual({ ...NO_FILTER, label: 'Unknown' });
    expect(parseCatParam('uncategorized', lists)).toEqual({
      ...NO_FILTER,
      category: UNCATEGORIZED,
    });
    for (const empty of [undefined, '', 'All']) expect(parseCatParam(empty, lists)).toBe(NO_FILTER);
  });

  it('keeps links to renamed tags working, before and after the lists change', () => {
    const before = [makeList({ officialTag: ['Altador Cup 2026'] })];
    const after = [makeList({ officialCategory: 'Events', officialTag: ['Altador Cup'] })];

    expect(parseCatParam('Altador Cup 2026', before).label).toBe('Altador Cup 2026');
    expect(parseCatParam('Altador Cup 2026', after).label).toBe('Altador Cup');
    expect(parseCatParam('Other Events', after).category).toBe('Events');
  });

  describe('hub state in the URL', () => {
    const parse = (search: string) => parseHubParams(new URLSearchParams(search), lists);

    it('reads back every filter and tab it writes', () => {
      const filters = [
        NO_FILTER,
        withCategory('NC Mall'),
        { ...NO_FILTER, label: 'Quest Log' },
        { ...NO_FILTER, category: 'Quests', label: 'Dailies' },
        { ...NO_FILTER, onlyCurrent: true },
        { ...NO_FILTER, onlyCurrent: true, label: 'Wonderclaw' },
      ];
      for (const filter of filters) {
        for (const tab of ['featured', 'all', 'categories'] as const) {
          expect(parse(formatHubParams({ filter, tab }))).toEqual({ filter, tab });
        }
      }
    });

    it('leaves the default tab out of the URL', () => {
      expect(formatHubParams({ filter: NO_FILTER, tab: 'featured' })).toBe('');
      expect(formatHubParams({ filter: NO_FILTER, tab: 'all' })).toBe('tab=all');
      expect(formatHubParams({ filter: withCategory('NC Mall'), tab: 'all' })).toBe('cat=NC+Mall');
    });

    it('keeps the older ?cat= links and ignores unknown tabs', () => {
      const label = { ...NO_FILTER, label: 'Quest Log' };
      expect(parse('cat=quest%20log')).toEqual({ filter: label, tab: 'all' });
      expect(parse('tag=quest%20log&tab=nope')).toEqual({ filter: label, tab: 'all' });
      expect(parse('groupBy=year')).toEqual({ filter: NO_FILTER, tab: 'featured' });
    });
  });

  it('has popular filters whose category exists', () => {
    for (const { filter } of POPULAR_FILTERS) {
      expect(OFFICIAL_LIST_CATEGORIES).toContain(filter.category);
    }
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
      officialCategory: 'Events',
      officialTag: ['Advent Calendar'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2026-12-31T00:00:00.000Z',
    });
    const dacardia = makeList({
      internal_id: 101,
      name: 'Tales of Dacardia Dec',
      officialCategory: 'Games',
      officialTag: ['Tales of Dacardia'],
      seriesStart: '2026-12-16T00:00:00.000Z',
      seriesEnd: '2027-01-03T00:00:00.000Z',
    });
    const noEnd = makeList({
      internal_id: 102,
      name: 'No End Event',
      officialCategory: 'Plots',
      officialTag: ['Faerie Fragments'],
      seriesStart: '2026-12-17T00:00:00.000Z',
      seriesEnd: null,
    });
    const endedYesterday = makeList({
      internal_id: 103,
      name: 'Ended Yesterday',
      officialCategory: 'Games',
      officialTag: ['Tales of Dacardia'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2026-12-24T00:00:00.000Z',
    });
    const prizeShopYearLong = makeList({
      internal_id: 104,
      name: 'Year-long Prize Shop',
      officialCategory: 'Events',
      officialTag: ['Faerie Festival'],
      seriesStart: '2026-09-20T00:00:00.000Z',
      seriesEnd: '2027-09-20T00:00:00.000Z',
    });
    const questLogPool = makeList({
      internal_id: 105,
      name: 'Weekly Pool',
      officialCategory: 'Quests',
      officialTag: ['Quest Log'],
      seriesStart: '2026-12-01T00:00:00.000Z',
      seriesEnd: '2027-01-15T00:00:00.000Z',
    });

    const ncDates = {
      officialCategory: 'NC Mall',
      seriesStart: '2026-10-16T00:00:00.000Z',
      seriesEnd: '2026-12-31T00:00:00.000Z',
    };
    const ncEvent = makeList({ internal_id: 106, officialTag: ['NC Event', 'Events'], ...ncDates });
    const ncGame = makeList({ internal_id: 107, officialTag: ['Wonderclaw', 'Games'], ...ncDates });

    const active = getSecondaryActiveEvents(
      [flagship, dacardia, noEnd, endedYesterday, prizeShopYearLong, questLogPool, ncEvent, ncGame],
      '2026-12-25',
      new Set([100])
    );

    expect(active.map((l) => l.internal_id)).toEqual([101, 106]);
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

  it('sorts by the last update, whatever the list date', () => {
    const edited = { ...older, updatedAt: '2026-12-20T00:00:00.000Z' };
    const untouched = { ...newer, updatedAt: '2026-12-01T00:00:00.000Z' };
    const sorted = sortOfficialLists([untouched, edited], 'updated');
    expect(sorted.map((l) => l.internal_id)).toEqual([1, 2]);
  });

  it('starts from the last updated only when something is filtered', () => {
    expect(getDefaultSort(NO_FILTER)).toBe('newest');
    expect(getDefaultSort({ ...NO_FILTER, category: 'Dailies' })).toBe('updated');
    expect(getDefaultSort({ ...NO_FILTER, label: 'Stamps' })).toBe('updated');
    expect(getDefaultSort({ ...NO_FILTER, onlyCurrent: true })).toBe('updated');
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

    expect(filterListsForCategory(lists, winter!)).toHaveLength(3);
  });

  it('leaves the past Quest Log pools out of the Dailies guide, but not out of their own', () => {
    const inDailies = (...officialTag: string[]) =>
      makeList({ officialCategory: 'Dailies', officialTag });
    const current = inDailies('Quest Log', 'Premium');
    const pastPool = inDailies('Quest Log', 'Retired Pools');
    const otherPastPool = inDailies('Retired Pools');
    const lists = [current, pastPool, otherPastPool];

    const dailies = getOfficialCategory('dailies')!;
    expect(filterListsForCategory(lists, dailies)).toEqual([current, otherPastPool]);
    const questLog = getOfficialCategory('quest-log')!;
    expect(filterListsForCategory(lists, questLog)).toEqual([current, pastPool]);
  });
});
