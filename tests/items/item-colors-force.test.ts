import { beforeEach, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

const checkAuthMock = vi.hoisted(() => vi.fn());
const prismaMock = vi.hoisted(() => ({
  itemColor: { deleteMany: vi.fn(), createMany: vi.fn() },
}));

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: checkAuthMock }));
vi.mock('@pages/api/v1/items/[id_name]', () => ({
  getItem: async () => ({ internal_id: 1, image_id: 'img' }),
}));
vi.mock('@pages/api/v1/items/colors', () => ({
  getItemColor: async () => ({ img: { vibrant: {} } }),
}));
vi.mock('@utils/item/itemColorThief', () => ({ getColorThiefSwatchRows: async () => [] }));
vi.mock('@utils/item/revalidateItem', () => ({
  ItemRevalidateTags: { colors: () => [] },
  revalidateItem: vi.fn(),
}));

import handler from '@pages/api/v1/items/[id_name]/colors';

const get = async (query: Record<string, string>) => {
  const res = { statusCode: 200 };
  const api = {
    status: (code: number) => ((res.statusCode = code), api),
    json: () => api,
    setHeader: () => api,
  };
  await handler(
    { method: 'GET', query: { id_name: '1', ...query } } as unknown as NextApiRequest,
    api as unknown as NextApiResponse
  );
  return res.statusCode;
};

beforeEach(() => {
  vi.clearAllMocks();
});

test.each([
  ['logged out', null, 401],
  ['regular user', { isAdmin: false }, 403],
])('force=true is refused for a %s', async (_name, user, status) => {
  checkAuthMock.mockResolvedValue({ user });

  expect(await get({ force: 'true' })).toBe(status);
  expect(prismaMock.itemColor.deleteMany).not.toHaveBeenCalled();
});

test('force=true regenerates the colors for an admin', async () => {
  checkAuthMock.mockResolvedValue({ user: { isAdmin: true } });

  expect(await get({ force: 'true' })).toBe(200);
  expect(prismaMock.itemColor.deleteMany).toHaveBeenCalledOnce();
});

test('reading the colors needs no login', async () => {
  expect(await get({})).toBe(200);
  expect(checkAuthMock).not.toHaveBeenCalled();
  expect(prismaMock.itemColor.deleteMany).not.toHaveBeenCalled();
});
