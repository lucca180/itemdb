import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { Prisma } from '@prisma/generated/client';

const prismaMock = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  priceProcess2: { createMany: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  restockAuctionHistory: { createMany: vi.fn() },
  priceProcessHistory: { deleteMany: vi.fn() },
}));

const validateExtractorHash = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/api/hashValidator', () => ({ validateExtractorHash }));
vi.mock('@utils/api/clientIp', () => ({ getClientIp: () => '127.0.0.1' }));
vi.mock('@pages/api/v1/items/many', () => ({
  getManyItems: async ({ item_id }: { item_id?: string[] }) =>
    Object.fromEntries(
      (item_id ?? []).map((id) => [id, { internal_id: Number(id), price: { value: null } }])
    ),
}));

import handler from '@pages/api/v1/prices';

const price = (type: unknown, value = 5000) => ({
  item_id: 100,
  name: 'Plushie',
  owner: 'abc***',
  stock: 1,
  value,
  type,
  neo_id: 777,
  otherInfo: ['closed', 'xyz***'],
});

const post = async (itemPrices: unknown[]) => {
  const res = {
    statusCode: 200,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  };

  await handler(
    {
      method: 'POST',
      headers: {},
      body: { payload: { lang: 'en', itemPrices }, hash: 'hash' },
    } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );

  return res;
};

const savedTypes = () =>
  [prismaMock.priceProcess2.createMany, prismaMock.restockAuctionHistory.createMany].flatMap(
    (mock) => mock.mock.calls.flatMap(([{ data }]) => data.map((row: { type: string }) => row.type))
  );

/** saveAuctionHistory passes a whole Prisma.sql; the last seen upsert is a tagged template. */
const auctionHistoryWrites = () =>
  prismaMock.$executeRaw.mock.calls.filter(
    ([query]) => query instanceof Prisma.Sql && query.sql.includes('RestockAuctionHistory')
  );

beforeEach(() => {
  vi.clearAllMocks();
  validateExtractorHash.mockResolvedValue({ valid: true, mode: 'new', versionCode: 211 });
  prismaMock.priceProcess2.findMany.mockResolvedValue([]);
});

describe('POST /api/v1/prices accepted types', () => {
  test('saves every type the extractor collects', async () => {
    const res = await post(['sw', 'ssw', 'usershop', 'restock'].map((type) => price(type)));

    expect(res.statusCode).toBe(200);
    expect(savedTypes()).toEqual(['sw', 'ssw', 'usershop', 'restock']);
  });

  test.each(['trade', 'auction-sold', 'made-up', 'SW', undefined, ['sw']])(
    'skips the unknown type %j and keeps the rest of the request',
    async (type) => {
      const res = await post([price(type, 5_000_000), price('sw')]);

      expect(res.statusCode).toBe(200);
      expect(savedTypes()).toEqual(['sw']);
    }
  );

  test('skips auctions from the extractor without failing the request', async () => {
    const res = await post([price('auction', 5_000_000)]);

    expect(res.statusCode).toBe(200);
    expect(prismaMock.$executeRaw).not.toHaveBeenCalled();
    expect(savedTypes()).toEqual([]);
  });

  test('saves auctions from Tarnum', async () => {
    validateExtractorHash.mockResolvedValue({ valid: true, mode: 'bypass', versionCode: null });

    await post([price('auction', 5_000_000)]);

    expect(auctionHistoryWrites()).toHaveLength(1);
    expect(savedTypes()).toEqual(['auction']);
  });

  test('skips unknown types from Tarnum too', async () => {
    validateExtractorHash.mockResolvedValue({ valid: true, mode: 'bypass', versionCode: null });

    await post([price('trade')]);

    expect(savedTypes()).toEqual([]);
  });
});
