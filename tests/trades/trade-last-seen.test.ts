import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { Prisma } from '@prisma/generated/client';

const prismaMock = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  trades: { findFirst: vi.fn(), create: vi.fn() },
}));

const getManyItems = vi.hoisted(() => vi.fn());

vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/api/hashValidator', () => ({
  validateExtractorHash: vi.fn().mockResolvedValue({ valid: true }),
}));
vi.mock('@utils/api/clientIp', () => ({ getClientIp: () => '127.0.0.1' }));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: vi.fn() }));
vi.mock('@utils/item/imageId', () => ({ getImageId: (img: string) => img.split('/').pop() }));
vi.mock('@utils/utils', () => ({ shouldSkipTrade: () => false }));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems }));
vi.mock('@pages/api/v1/prices', () => ({ newCreatePriceProcessFlow: vi.fn() }));
vi.mock('@pages/api/v1/trades/autoPrice2', () => ({ autoPriceTrades2: vi.fn() }));

import handler from '@pages/api/v1/trades';

const ITEMS: Record<string, number> = { plushie: 100, duck: 200, codestone: 300 };

const lot = (tradeID: number, names: string[]) => ({
  tradeID,
  owner: 'someone',
  wishList: '1m',
  items: names.map((name, order) => ({
    name,
    img: `https://images.neopets.com/items/${name}.gif`,
    order,
    amount: 1,
  })),
});

const post = async (tradeLots: unknown[]) => {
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
      body: { lang: 'en', tradeLots },
    } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );

  return res;
};

const lastSeenIids = () =>
  prismaMock.$executeRaw.mock.calls.flatMap(([strings, ...values]) =>
    Prisma.sql(strings, ...values).values.filter((v): v is number => typeof v === 'number')
  );

beforeEach(() => {
  vi.clearAllMocks();
  getManyItems.mockImplementation(async ({ name_image_id }: { name_image_id: string[][] }) =>
    Object.fromEntries(
      name_image_id
        .filter(([name]) => name in ITEMS)
        .map(([name, imageId]) => [
          `${encodeURI(name.toLowerCase())}_${imageId}`,
          { internal_id: ITEMS[name], price: { value: null, addedAt: null } },
        ])
    )
  );
  prismaMock.trades.findFirst.mockResolvedValue(null);
  prismaMock.trades.create.mockImplementation(async ({ data }) => ({
    ...data,
    items: data.items.create,
  }));
});

describe('POST /api/v1/trades last seen', () => {
  test('a repeated lot (same owner + hash) still refreshes its items', async () => {
    prismaMock.trades.findFirst.mockResolvedValue({ trade_id: 1 });

    await post([lot(1, ['plushie', 'duck'])]);

    expect(prismaMock.trades.create).not.toHaveBeenCalled();
    expect(lastSeenIids()).toEqual([100, 200]);
  });

  test('a lot whose trade_id already exists still refreshes its items', async () => {
    prismaMock.trades.create.mockRejectedValue(new Error('Unique constraint failed'));

    await post([lot(2, ['codestone'])]);

    expect(lastSeenIids()).toEqual([300]);
  });

  test('skips lots with an unknown item and dedupes ids across lots', async () => {
    await post([lot(3, ['duck', 'plushie']), lot(4, ['plushie']), lot(5, ['duck', 'unknown'])]);

    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
    expect(lastSeenIids()).toEqual([100, 200]);
  });

  test('does not write when no lot is recognized', async () => {
    await post([lot(6, ['unknown'])]);

    expect(prismaMock.$executeRaw).not.toHaveBeenCalled();
  });
});
