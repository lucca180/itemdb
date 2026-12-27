import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import type { UserList } from '@types';

const prismaMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  userList: { findMany: vi.fn() },
}));
const checkAuthMock = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));

import labelsHandle from '@pages/api/admin/official-labels';
import { getSimilarLists } from '@pages/api/v1/lists/[username]/[list_id]/similar';

beforeEach(() => vi.clearAllMocks());

describe('GET /api/admin/official-labels', () => {
  const get = async (user: { isAdmin: boolean } | null) => {
    checkAuthMock.mockResolvedValue({ user });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    await labelsHandle(
      { method: 'GET', headers: {} } as NextApiRequest,
      res as unknown as NextApiResponse
    );
    return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
  };

  test('is only for admins', async () => {
    expect((await get(null)).status).toBe(401);
    expect((await get({ isAdmin: false })).status).toBe(403);
    expect(prismaMock.userList.findMany).not.toHaveBeenCalled();
  });

  test('returns each label once, most used first', async () => {
    prismaMock.userList.findMany.mockResolvedValue([
      { official_tag: 'Stamps' },
      { official_tag: 'Premium, NC Event' },
      { official_tag: 'nc event' },
      { official_tag: '' },
    ]);
    const { status, body } = await get({ isAdmin: true });

    expect(status).toBe(200);
    expect(body).toEqual(['NC Event', 'Stamps', 'Premium']);
  });
});

describe('getSimilarLists', () => {
  const row = (internal_id: number, official_category: string, official_tag: string | null) => ({
    internal_id,
    official_category,
    official_tag,
  });

  test('completes the text matches with shared labels first, then the same category', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ internal_id: 1 }, { internal_id: 2 }]);
    prismaMock.userList.findMany
      .mockResolvedValueOnce([
        row(3, 'Events', null),
        row(4, 'NC Mall', 'Neopies'),
        row(5, 'Events', 'Neopies, NC Event'),
      ])
      .mockResolvedValueOnce([]);
    const list = {
      internal_id: 1,
      name: 'Neopies 2026',
      officialCategory: 'Events',
      officialTag: ['Neopies', 'NC Event'],
    } as UserList;

    await getSimilarLists(list, 4);

    const [, finalQuery] = prismaMock.userList.findMany.mock.calls;
    expect(finalQuery[0].where.internal_id.in).toEqual([2, 5, 4, 3]);
  });

  test('ignores case and lists that only match part of a label', async () => {
    prismaMock.$queryRaw.mockResolvedValue([]);
    prismaMock.userList.findMany
      .mockResolvedValueOnce([row(3, 'Games', 'Mobile Games'), row(4, 'Plots', 'games')])
      .mockResolvedValueOnce([]);
    const list = {
      internal_id: 1,
      name: 'Wonderclaw',
      officialCategory: 'NC Mall',
      officialTag: ['Games'],
    } as UserList;

    await getSimilarLists(list, 3);

    const [, finalQuery] = prismaMock.userList.findMany.mock.calls;
    expect(finalQuery[0].where.internal_id.in).toEqual([4]);
  });
});
