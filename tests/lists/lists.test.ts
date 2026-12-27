import { expect, test, describe, vi } from 'vitest';

/**
 * In-memory tables. `matches` applies the Prisma `where` of each query, so visibility and tag
 * filters are really exercised. There are no write methods: a test that tries to write fails.
 */
const db = vi.hoisted(() => {
  const createdAt = new Date('2026-01-01T00:00:00Z');

  const makeUser = (id: string, username: string) => ({
    id,
    username,
    email: `${username}@example.com`,
    neo_user: null,
    role: 'USER',
    last_login: createdAt,
    createdAt,
  });

  const users = [makeUser('owner-id', 'owner'), makeUser('other-id', 'other')];

  const makeList = (internal_id: number, overrides: Record<string, unknown> = {}) => ({
    internal_id,
    name: `List ${internal_id}`,
    description: null,
    user_id: 'owner-id',
    cover_url: null,
    official: false,
    createdAt,
    updatedAt: createdAt,
    purpose: 'none',
    visibility: 'public',
    sortBy: 'name',
    sortDir: 'asc',
    order: null,
    dynamicType: null,
    official_tag: null,
    official_category: null,
    slug: `list-${internal_id}`,
    visibleItemCount: 0,
    seo_title: 'SEO title',
    seo_description: 'SEO description',
    ...overrides,
  });

  const makeOfficial = (
    internal_id: number,
    official_tag: string | null,
    official_category: string | null = null
  ) =>
    makeList(internal_id, { user_id: 'other-id', official: true, official_tag, official_category });

  const lists = [
    makeList(1, { visibleItemCount: 6 }),
    makeList(2, { visibility: 'private' }),
    makeList(3, { visibility: 'unlisted' }),
    makeList(4, { user_id: 'other-id' }),
    makeOfficial(10, 'Altador Cup'),
    makeOfficial(11, 'Altador Cup Prizes'),
    makeOfficial(12, 'Festival of Neggs'),
    makeOfficial(13, 'Stamps'),
    makeOfficial(14, 'Stamps, Festival of Neggs'),
    makeOfficial(15, null),
    makeOfficial(16, ''),
    makeOfficial(17, null, 'Dailies'),
    makeOfficial(18, 'Dailies', 'Quests'),
  ];

  const makeItem = (list_id: number, item_iid: number, isHidden = false) => ({
    internal_id: list_id * 1000 + item_iid,
    list_id,
    item_iid,
    addedAt: createdAt,
    updatedAt: createdAt,
    capValue: null,
    amount: 1,
    imported: false,
    order: null,
    isHighlight: false,
    isHidden,
    seriesStart: null,
    seriesEnd: null,
  });

  const listItems = [
    ...[101, 102, 103, 104, 105, 106].map((iid) => makeItem(1, iid)),
    makeItem(1, 107, true),
    makeItem(2, 101),
  ];

  const matches = (row: any, where: any): boolean =>
    Object.entries(where ?? {}).every(([key, cond]: [string, any]) => {
      if (cond === undefined) return true;
      if (key === 'OR') return cond.some((branch: any) => matches(row, branch));
      if (key === 'user')
        return matches(
          users.find((user) => user.id === row.user_id),
          cond
        );
      // the database collation is case-insensitive
      if (typeof cond === 'string') return row[key]?.toLowerCase() === cond.toLowerCase();
      if (cond === null || typeof cond !== 'object') return row[key] === cond;
      if (cond.in) return cond.in.includes(row[key]);
      if (cond.contains) return !!row[key]?.toLowerCase().includes(cond.contains.toLowerCase());
      throw new Error(`Unsupported filter on "${key}": ${JSON.stringify(cond)}`);
    });

  const findMany =
    (rows: any[]) =>
    async ({ where, take }: { where?: any; take?: number } = {}) =>
      rows
        .filter((row) => matches(row, where))
        .slice(0, take)
        .map((row) => ({ ...row }));

  const prisma = {
    user: {
      findFirst: async (args: any) => (await findMany(users)(args))[0] ?? null,
      findMany: findMany(users),
    },
    userList: {
      findFirst: async (args: any) => {
        const [list] = await findMany(lists)(args);
        return list ? { ...list, user: users.find((user) => user.id === list.user_id) } : null;
      },
      findMany: findMany(lists),
    },
    listItems: { findMany: findMany(listItems) },
  };

  const toItemData = (iid: number) => ({ internal_id: iid, name: `Item ${iid}` });

  return { prisma, listItems, toItemData };
});

vi.mock('@utils/prisma', () => ({ default: db.prisma }));

// Raw SQL: only the contract ListService relies on (list, hidden items and limit)
vi.mock('@pages/api/v1/search', () => ({
  doSearch: async (
    _query: string,
    filters: { limit: number },
    _stats: boolean,
    listId: number,
    includeHidden: boolean
  ) => ({
    content: db.listItems
      .filter((item) => item.list_id === listId && (includeHidden || !item.isHidden))
      .slice(0, filters.limit)
      .map((item) => db.toItemData(item.item_iid)),
  }),
  searchItemIds: vi.fn(),
}));

vi.mock('@pages/api/v1/items/many', () => ({
  getManyItems: async ({ id }: { id: string[] }) =>
    Object.fromEntries(id.map((iid) => [iid, db.toItemData(Number(iid))])),
}));

import { ListService } from '@services/ListService';

const owner = { id: 'owner-id', username: 'owner' } as any;
const otherUser = { id: 'other-id', username: 'other' } as any;

const testList = {
  list_id: 1,
  username: 'owner',
  hiddenItem: 107,
  listCount: 6,
};

const privateList = 2;

describe.concurrent('List Service tests', () => {
  describe.concurrent('Get User Lists tests', () => {
    test("Get user's list as guest", async () => {
      const listService = ListService.init();
      const lists = await listService.getUserLists({ username: 'owner' });

      const hasHidden = lists.some((l) => l.visibility !== 'public');

      expect(lists.length).toBeGreaterThan(0);
      expect(hasHidden).toBe(false);
    });

    test("Get user's list as owner", async () => {
      const listService = ListService.initUser(owner);
      const lists = await listService.getUserLists({ username: 'owner' });

      const hasHidden = lists.some((l) => l.visibility !== 'public');

      expect(lists.length).toBeGreaterThan(0);
      expect(hasHidden).toBe(true);
    });

    test("Get user's lists lite as guest", async () => {
      const listService = ListService.init();
      const lists = await listService.getUserListsLite({ username: 'owner' });

      expect(lists.length).toBeGreaterThan(0);
      for (const list of lists) {
        expect(Object.keys(list).sort()).toEqual(
          [
            'dynamicType',
            'internal_id',
            'linkedListId',
            'name',
            'official',
            'purpose',
            'updatedAt',
          ].sort()
        );
      }
    });

    test("Get user's lists lite as owner includes private", async () => {
      const listService = ListService.initUser(owner);
      const fullLists = await listService.getUserLists({ username: 'owner' });
      const liteLists = await listService.getUserListsLite({ username: 'owner' });

      expect(liteLists.length).toBe(fullLists.length);
      expect(liteLists.length).toBeGreaterThan(
        (await ListService.init().getUserListsLite({ username: 'owner' })).length
      );
    });
  });

  describe.concurrent('Profile only has lists of its owner tests', () => {
    const getIds = async (viewer: any) => {
      const listService = ListService.initUser(viewer);
      const [lists, liteLists] = await Promise.all([
        listService.getUserLists({ username: 'owner' }),
        listService.getUserListsLite({ username: 'owner' }),
      ]);

      return [lists, liteLists].map((res) => res.map((list) => list.internal_id).sort());
    };

    test('Owner sees all of their lists', async () => {
      expect(await getIds(owner)).toEqual([
        [1, 2, 3],
        [1, 2, 3],
      ]);
    });

    test('Guest and other users only see the public ones', async () => {
      expect(await getIds(null)).toEqual([[1], [1]]);
      expect(await getIds(otherUser)).toEqual([[1], [1]]);
    });
  });

  describe.concurrent('Official lists by category tests', () => {
    const listService = ListService.init();
    const hasTag = (tags: string[], tag: string) => tags.some((t) => t.toLowerCase() === tag);

    test('Single tag only returns lists with that exact tag', async () => {
      const lists = await listService.getOfficialListsCat('altador cup', 3000);

      expect(lists.length).toBeGreaterThan(0);
      for (const list of lists) {
        expect(hasTag(list.officialTag, 'altador cup')).toBe(true);
      }
    });

    test('Comma-separated tags return the union of each tag', async () => {
      const [neggs, stamps, both] = await Promise.all([
        listService.getOfficialListsCat('festival of neggs', 3000),
        listService.getOfficialListsCat('stamps', 3000),
        listService.getOfficialListsCat('festival of neggs, stamps', 3000),
      ]);

      const expectedIds = new Set([...neggs, ...stamps].map((list) => list.internal_id));

      expect(neggs.length).toBeGreaterThan(0);
      expect(stamps.length).toBeGreaterThan(0);
      expect(both.map((list) => list.internal_id).sort()).toEqual([...expectedIds].sort());
    });

    test('A category returns its lists and the ones that have it as a label', async () => {
      const lists = await listService.getOfficialListsCat('dailies', 3000);

      expect(lists.map((list) => list.internal_id)).toEqual([17, 18]);
    });

    test('Uncategorized returns only lists without category and labels', async () => {
      const lists = await listService.getOfficialListsCat('uncategorized', 3000);

      expect(lists.map((list) => list.internal_id)).toEqual([15, 16]);
    });
  });

  describe.concurrent('Valid List as Guest tests', () => {
    const listService = ListService.init();

    test('Get List', async () => {
      const list = await listService.getList({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(list).not.toBeNull();
      expect(list?.itemCount).toBe(testList.listCount);
      expect(list).not.toHaveProperty('seoTitle');
      expect(list).not.toHaveProperty('seoDescription');
    });

    test('Get List Item Data', async () => {
      const listItemsRes = await listService.getListItems({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(listItemsRes?.length).toBe(testList.listCount);
      expect(listItemsRes?.find((i) => i.internal_id === testList.hiddenItem)).toBeUndefined();
    });

    test('Get List Item Data respects limit', async () => {
      const listItemsRes = await listService.getListItems({
        listId: testList.list_id,
        username: testList.username,
        limit: 4,
      });

      expect(listItemsRes?.length).toBe(4);
    });

    test('Get List Item Info', async () => {
      const listItemsProm = listService.getListItemInfo({
        listId: testList.list_id,
        username: testList.username,
      });

      const listItemsRes = await listItemsProm;

      expect(listItemsRes?.length).toBe(testList.listCount);
      expect(listItemsRes?.find((i) => i.isHidden)).toBeUndefined();
    });

    test('Preload List Items', async () => {
      const preloadData = await listService.preloadListItems({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(preloadData?.items.length).toBe(testList.listCount);
      expect(preloadData?.items.find((i) => i.item_iid === testList.hiddenItem)).toBeUndefined();
      expect(Object.keys(preloadData?.itemData || {}).length).toBeLessThanOrEqual(
        testList.listCount
      );
    });
  });

  describe.concurrent('Valid List as Owner tests', () => {
    const listService = ListService.initUser(owner);

    test('Get List', async () => {
      const list = await listService.getList({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(list).not.toBeNull();
      expect(list?.itemCount).toBe(testList.listCount);
    });

    test('Get List Item Data', async () => {
      const listItemsRes = await listService.getListItems({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(listItemsRes?.length).toBe(testList.listCount + 1);
      expect(listItemsRes?.find((i) => i.internal_id === testList.hiddenItem)).toBeDefined();
    });

    test('Get List Item Info', async () => {
      const listItemsRes = await listService.getListItemInfo({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(listItemsRes?.length).toBe(testList.listCount + 1);
      expect(listItemsRes?.find((i) => i.isHidden)).toBeDefined();
    });

    test('Preload List Items', async () => {
      const preloadData = await listService.preloadListItems({
        listId: testList.list_id,
        username: testList.username,
      });

      expect(preloadData?.items.length).toBe(testList.listCount);
      expect(preloadData?.items.find((i) => i.item_iid === testList.hiddenItem)).toBeUndefined();
      expect(Object.keys(preloadData?.itemData || {}).length).toBeLessThanOrEqual(
        testList.listCount
      );
    });
  });

  test('Private List as Owner', async () => {
    const list = await ListService.initUser(owner).getList({
      listId: privateList,
      username: testList.username,
    });

    expect(list?.internal_id).toBe(privateList);
  });

  describe.concurrent.each([
    ['Guest', null],
    ['another User', otherUser],
  ])('Private List as %s tests', (_name, viewer) => {
    const listService = ListService.initUser(viewer);

    test('Get List', async () => {
      const list = await listService.getList({
        listId: privateList,
        username: testList.username,
      });

      expect(list).toBeNull();
    });

    test('Get List Item Data', async () => {
      const listItemsRes = await listService.getListItems({
        listId: privateList,
        username: testList.username,
      });

      expect(listItemsRes).toBeNull();
    });

    test('Get List Item Info', async () => {
      const listItemsRes = await listService.getListItemInfo({
        listId: privateList,
        username: testList.username,
      });

      expect(listItemsRes).toBeNull();
    });

    test('Preload List Items', async () => {
      const preloadData = await listService.preloadListItems({
        listId: privateList,
        username: testList.username,
      });

      expect(preloadData).toBeNull();
    });
  });
});
