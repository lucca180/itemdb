import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const prismaMock = vi.hoisted(() => ({
  userList: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
  },
  slugRedirect: {
    deleteMany: vi.fn(async () => ({ count: 0 })),
    upsert: vi.fn(),
  },
  // the list info update runs in a transaction (slug redirects)
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prismaMock)),
}));
const checkAuthMock = vi.hoisted(() => vi.fn());
const updateItemsMock = vi.hoisted(() => vi.fn());
const logOfficialListActionMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));
vi.mock('@utils/triggerAppRevalidation', () => ({ triggerAppRevalidation: vi.fn() }));
vi.mock('@services/ListService', () => ({
  ListService: {
    updateItems: updateItemsMock,
    getInvalidItemUpdate: () => null,
    adminListSeoWriteData: () => ({}),
  },
}));
vi.mock('@services/OfficialListLogService', () => ({
  logOfficialListAction: logOfficialListActionMock,
}));

import { canDeleteList, canEditListInfo } from '@utils/list/listPermissions';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';
import listHandle from '@pages/api/v1/lists/[username]/[list_id]/index';
import listsHandle from '@pages/api/v1/lists/[username]/index';
import dynamicHandle from '@pages/api/v1/lists/[username]/[list_id]/dynamic';

const CURATOR = { id: 'curator-id', username: 'curator', isAdmin: false, banned: false };
const ADMIN = { id: 'admin-id', username: 'admin', isAdmin: true, banned: false };

const officialList = {
  internal_id: 10,
  name: 'Event Prizes',
  slug: 'event-prizes',
  user_id: CURATOR.id,
  official: true,
  // read by revalidateListCaches
  user: { username: CURATOR.username },
};

const personalList = { ...officialList, internal_id: 20, slug: 'my-list', official: false };

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: unknown) {
      this.body = data;
      return this;
    },
  };
  return res as typeof res & NextApiResponse;
}

const req = (method: string, query: Record<string, string>, body: Record<string, unknown>) =>
  ({ method, query, body, headers: {} }) as unknown as NextApiRequest;

describe('list permission rules', () => {
  test('owners edit their non-official lists', () => {
    expect(canEditListInfo({ official: false, ownerId: CURATOR.id }, CURATOR)).toBe(true);
  });

  test('curators cannot edit or delete their official lists', () => {
    expect(canEditListInfo({ official: true, ownerId: CURATOR.id }, CURATOR)).toBe(false);
    expect(canDeleteList({ official: true, ownerId: CURATOR.id }, CURATOR)).toBe(false);
  });

  test('admins edit and delete any list', () => {
    expect(canEditListInfo({ official: true, ownerId: CURATOR.id }, ADMIN)).toBe(true);
    expect(canDeleteList({ official: false, ownerId: CURATOR.id }, ADMIN)).toBe(true);
  });

  test('guests and other users cannot edit', () => {
    expect(canEditListInfo({ official: false, ownerId: CURATOR.id }, null)).toBe(false);
    expect(canEditListInfo({ official: false, ownerId: CURATOR.id }, { id: 'someone-else' })).toBe(
      false
    );
  });
});

describe('POST /api/v1/lists/[username]/[list_id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.userList.findMany.mockResolvedValue([]);
    prismaMock.userList.update.mockResolvedValue({});
  });

  test('curator cannot change official list info', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req(
        'POST',
        { username: 'curator', list_id: '10' },
        { name: 'New name', visibility: 'private' }
      ),
      res
    );

    expect(res.statusCode).toBe(403);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();
  });

  test('curator can still update official list items', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();
    const itemInfo = [{ internal_id: 1, item_iid: 2, amount: 3 }];

    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { action: 'update', itemInfo }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(updateItemsMock).toHaveBeenCalledWith(10, itemInfo);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();
  });

  test('item updates are logged with the item ids', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();
    const itemInfo = [{ internal_id: 1, item_iid: 2, amount: 3 }];

    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { action: 'update', itemInfo }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(logOfficialListActionMock).toHaveBeenCalledWith(
      officialList,
      'updateItems',
      { item_iids: [2] },
      CURATOR
    );
  });

  test('info changes are logged with the changed fields', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req('POST', { username: 'official', list_id: '10' }, { description: 'new' }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(logOfficialListActionMock).toHaveBeenCalledWith(
      { internal_id: 10, official: true },
      'updateInfo',
      { fields: ['description'] },
      ADMIN
    );
  });

  test("info changes on an official list revalidate its owner's profile lists", async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req('POST', { username: 'official', list_id: '10' }, { description: 'new' }),
      res
    );

    expect(res.statusCode).toBe(200);
    const { tags } = vi.mocked(triggerAppRevalidation).mock.calls[0][0];
    expect(tags).toContain('user-lists-official');
    expect(tags).toContain(`user-lists-${CURATOR.username}`);
  });

  test('non-admins cannot set official-only fields on their own lists', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(personalList);
    const res = mockRes();

    await listHandle(
      req(
        'POST',
        { username: 'curator', list_id: '20' },
        {
          name: 'My list',
          official: true,
          officialTag: 'events',
          officialCategory: 'Events',
          seriesType: 'listDates',
          seriesStart: '2026-01-01',
        }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    const { data } = prismaMock.userList.update.mock.calls[0][0];
    expect(data.name).toBe('My list');
    expect(data.official).toBeUndefined();
    expect(data.official_tag).toBeUndefined();
    expect(data.official_category).toBeUndefined();
    expect(data).not.toHaveProperty('seriesType');
    expect(data).not.toHaveProperty('seriesStart');
    // `official: true` from the body is ignored, so the slug is not moved to the official namespace
    expect(data.slug).toBe(personalList.slug);
    expect(prismaMock.userList.findMany).not.toHaveBeenCalled();
  });

  test('admins can change official list info', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req(
        'POST',
        { username: 'official', list_id: '10' },
        { description: 'new', officialTag: 'events' }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    const { data } = prismaMock.userList.update.mock.calls[0][0];
    expect(data.description).toBe('new');
    expect(data.official_tag).toBe('events');
  });

  test('admins set the category, and the labels are cleaned up', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req(
        'POST',
        { username: 'official', list_id: '10' },
        { officialCategory: 'Quests', officialTag: ' Quest Log, quests,Dailies , quest log,' }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    const { data } = prismaMock.userList.update.mock.calls[0][0];
    expect(data.official_category).toBe('Quests');
    expect(data.official_tag).toBe('Quest Log,Dailies');
  });

  test.each([
    ['an unknown category', officialList, { officialCategory: 'Mall' }],
    ['no category on an official list', officialList, { officialCategory: null }],
    ['a list made official without a category', personalList, { official: true }],
  ])('rejects %s', async (_, list, body) => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(list);
    const res = mockRes();

    await listHandle(
      req('POST', { username: 'official', list_id: String(list.internal_id) }, body),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/v1/lists/[username]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.userList.deleteMany.mockResolvedValue({ count: 1 });
  });

  test('curator cannot delete official lists', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.count.mockResolvedValue(1);
    const res = mockRes();

    await listsHandle(req('DELETE', { username: 'curator' }, { listIds: ['10', '20'] }), res);

    expect(res.statusCode).toBe(403);
    expect(prismaMock.userList.deleteMany).not.toHaveBeenCalled();
  });

  test('owners still delete their non-official lists', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.count.mockResolvedValue(0);
    const res = mockRes();

    await listsHandle(req('DELETE', { username: 'curator' }, { listIds: ['20'] }), res);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.userList.deleteMany).toHaveBeenCalledOnce();
  });

  test('admins can delete official lists', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findMany.mockResolvedValue([
      { internal_id: 10, official: true, name: officialList.name },
    ]);
    const res = mockRes();

    await listsHandle(req('DELETE', { username: 'curator' }, { listIds: ['10'] }), res);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.userList.count).not.toHaveBeenCalled();
    expect(prismaMock.userList.deleteMany).toHaveBeenCalledOnce();
    expect(logOfficialListActionMock).toHaveBeenCalledWith(
      { internal_id: 10, official: true, name: officialList.name },
      'deleteList',
      { name: officialList.name },
      ADMIN
    );
  });
});

describe('POST /api/v1/lists/[username]/[list_id]/dynamic', () => {
  beforeEach(() => vi.clearAllMocks());

  test('curator cannot turn an official list into a dynamic list', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findFirst.mockResolvedValue(officialList);
    const res = mockRes();

    await dynamicHandle(
      req(
        'POST',
        { username: 'curator', list_id: '10' },
        { dynamicType: 'addOnly', queryData: { s: 'test' } }
      ),
      res
    );

    expect(res.statusCode).toBe(403);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();
  });
});

describe('POST /api/v1/lists/[username]', () => {
  beforeEach(() => vi.clearAllMocks());

  test('saves sortBy and sortDir from sortInfo when creating a list', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findFirst.mockResolvedValue(null);
    prismaMock.userList.create.mockResolvedValue({
      ...personalList,
      sortBy: 'price',
      sortDir: 'desc',
    });
    const res = mockRes();

    await listsHandle(
      req(
        'POST',
        { username: 'curator' },
        {
          name: 'My Priced List',
          purpose: 'none',
          visibility: 'public',
          sortInfo: { sortBy: 'price', sortDir: 'desc' },
        }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(prismaMock.userList.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sortBy: 'price',
          sortDir: 'desc',
        }),
      })
    );
  });

  test('official lists need a valid category', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findMany.mockResolvedValue([]);
    prismaMock.userList.create.mockResolvedValue(officialList);
    const create = async (extra: Record<string, unknown>) => {
      const res = mockRes();
      const body = { name: 'Event Prizes', purpose: 'none', visibility: 'public', official: true };
      await listsHandle(req('POST', { username: 'admin' }, { ...body, ...extra }), res);
      return res.statusCode;
    };

    expect(await create({})).toBe(400);
    expect(await create({ officialCategory: 'Mall' })).toBe(400);
    expect(prismaMock.userList.create).not.toHaveBeenCalled();

    expect(await create({ officialCategory: 'Events', officialTag: 'Neopies,events' })).toBe(200);
    const { data } = prismaMock.userList.create.mock.calls[0][0];
    expect(data.official_category).toBe('Events');
    expect(data.official_tag).toBe('Neopies');
  });
});

describe('official pages cache (official-lists tag)', () => {
  const revalidatedTags = () =>
    vi.mocked(triggerAppRevalidation).mock.calls.flatMap(([payload]) => payload.tags);
  const newList = {
    name: 'Event Prizes',
    purpose: 'none',
    visibility: 'public',
    officialCategory: 'Events',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findMany.mockResolvedValue([]);
    prismaMock.userList.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.userList.update.mockResolvedValue({});
  });

  test.each([
    ['an official list', officialList, true],
    ['a personal list', personalList, false],
  ])('editing %s', async (_, list, expires) => {
    prismaMock.userList.findUnique.mockResolvedValue(list);
    const query = { username: 'curator', list_id: String(list.internal_id) };

    const infoRes = mockRes();
    await listHandle(req('POST', query, { description: 'new' }), infoRes);
    expect(infoRes.statusCode).toBe(200);
    expect(revalidatedTags().includes('official-lists')).toBe(expires);

    vi.mocked(triggerAppRevalidation).mockClear();
    const itemInfo = [{ internal_id: 1, item_iid: 2, amount: 3 }];
    const itemsRes = mockRes();
    await listHandle(req('POST', query, { action: 'update', itemInfo }), itemsRes);
    expect(itemsRes.statusCode).toBe(200);
    expect(revalidatedTags().includes('official-lists')).toBe(expires);
  });

  test('a list that stops being official leaves the official pages', async () => {
    prismaMock.userList.findUnique
      .mockResolvedValueOnce(officialList)
      // read again after the update
      .mockResolvedValue({ ...officialList, official: false });
    const res = mockRes();

    await listHandle(
      req('POST', { username: 'official', list_id: '10' }, { official: false }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(revalidatedTags()).toContain('official-lists');
  });

  test.each([
    ['an official list', officialList, true],
    ['a personal list', personalList, false],
  ])('creating %s', async (_, list, expires) => {
    prismaMock.userList.create.mockResolvedValue(list);
    const res = mockRes();

    await listsHandle(
      req('POST', { username: 'admin' }, { ...newList, official: list.official }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(revalidatedTags().includes('official-lists')).toBe(expires);
  });

  test.each([
    ['an official list', [{ internal_id: 10, official: true, name: 'Event Prizes' }], true],
    ['a personal list', [], false],
  ])('deleting %s', async (_, officialLists, expires) => {
    prismaMock.userList.findMany.mockResolvedValue(officialLists);
    const res = mockRes();

    await listsHandle(req('DELETE', { username: 'curator' }, { listIds: ['10'] }), res);

    expect(res.statusCode).toBe(200);
    expect(revalidatedTags().includes('official-lists')).toBe(expires);
  });

  test.each([
    ['an official list', officialList, true],
    ['a personal list', personalList, false],
  ])('turning %s into a dynamic list', async (_, list, expires) => {
    prismaMock.userList.findFirst
      .mockResolvedValueOnce(list)
      // the sync finds nothing to do
      .mockResolvedValue(null);
    const res = mockRes();

    await dynamicHandle(
      req(
        'POST',
        { username: 'admin', list_id: String(list.internal_id) },
        { dynamicType: 'addOnly', queryData: { s: 'test' } }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(revalidatedTags().includes('official-lists')).toBe(expires);
  });
});

describe('list color validation', () => {
  beforeEach(() => vi.clearAllMocks());

  const createBody = { name: 'My List', purpose: 'none', visibility: 'public' };

  test.each(['#12', 'FF6900', 'red', 123])(
    'rejects %j when creating and updating',
    async (colorHex) => {
      checkAuthMock.mockResolvedValue({ user: CURATOR });
      prismaMock.userList.findUnique.mockResolvedValue(personalList);

      const createRes = mockRes();
      await listsHandle(
        req('POST', { username: 'curator' }, { ...createBody, colorHex }),
        createRes
      );
      expect(createRes.statusCode).toBe(400);
      expect(prismaMock.userList.create).not.toHaveBeenCalled();

      const updateRes = mockRes();
      await listHandle(
        req('POST', { username: 'curator', list_id: '20' }, { colorHex }),
        updateRes
      );
      expect(updateRes.statusCode).toBe(400);
      expect(prismaMock.userList.update).not.toHaveBeenCalled();
    }
  );

  test.each([
    [' #FF6900 ', '#FF6900'],
    ['#fff', '#fff'],
    ['', ''],
  ])('saves %j as %j when creating and updating', async (colorHex, saved) => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(personalList);
    prismaMock.userList.findMany.mockResolvedValue([]);
    prismaMock.userList.create.mockResolvedValue(personalList);

    const createRes = mockRes();
    await listsHandle(req('POST', { username: 'curator' }, { ...createBody, colorHex }), createRes);
    expect(createRes.statusCode).toBe(200);
    expect(prismaMock.userList.create.mock.calls[0][0].data.colorHex).toBe(saved);

    const updateRes = mockRes();
    await listHandle(req('POST', { username: 'curator', list_id: '20' }, { colorHex }), updateRes);
    expect(updateRes.statusCode).toBe(200);
    expect(prismaMock.userList.update.mock.calls[0][0].data.colorHex).toBe(saved);
  });
});

describe('POST /api/v1/lists/[username]/[list_id] info validation & partial updates', () => {
  beforeEach(() => vi.clearAllMocks());

  test('runs update for falsy values (canBeLinked: false) without wiping omitted fields', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);
    const res = mockRes();

    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { canBeLinked: false }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(prismaMock.userList.update).toHaveBeenCalledOnce();
    const updateData = prismaMock.userList.update.mock.calls[0][0].data;
    expect(updateData.canBeLinked).toBe(false);
    expect(updateData.listUserTag).toBeUndefined();
    expect('seriesStart' in updateData).toBe(false);
    expect('seriesEnd' in updateData).toBe(false);
  });

  test('clears listUserTag to null when sent as empty string', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(personalList);
    const res = mockRes();

    await listHandle(req('POST', { username: 'curator', list_id: '20' }, { listUserTag: '' }), res);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.userList.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ listUserTag: null }),
      })
    );
  });

  test('rejects invalid visibility, purpose, or malformed series dates', async () => {
    checkAuthMock.mockResolvedValue({ user: ADMIN });
    prismaMock.userList.findUnique.mockResolvedValue(officialList);

    const badVis = mockRes();
    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { visibility: 'secret' }),
      badVis
    );
    expect(badVis.statusCode).toBe(400);

    const badPurpose = mockRes();
    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { purpose: 'buying' }),
      badPurpose
    );
    expect(badPurpose.statusCode).toBe(400);

    const badDate = mockRes();
    await listHandle(
      req('POST', { username: 'curator', list_id: '10' }, { seriesStart: '2026-99-99' }),
      badDate
    );
    expect(badDate.statusCode).toBe(400);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();
  });

  test('trims list name and rejects numeric-only names with surrounding spaces', async () => {
    checkAuthMock.mockResolvedValue({ user: CURATOR });
    prismaMock.userList.findUnique.mockResolvedValue(personalList);

    const numericRes = mockRes();
    await listHandle(
      req('POST', { username: 'curator', list_id: '20' }, { name: '  12345  ' }),
      numericRes
    );
    expect(numericRes.statusCode).toBe(400);
    expect(prismaMock.userList.update).not.toHaveBeenCalled();

    prismaMock.userList.findFirst.mockResolvedValue(null);
    const trimmedRes = mockRes();
    await listHandle(
      req('POST', { username: 'curator', list_id: '20' }, { name: '  Clean Name  ' }),
      trimmedRes
    );
    expect(trimmedRes.statusCode).toBe(200);
    expect(prismaMock.userList.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'Clean Name' }),
      })
    );
  });
});
