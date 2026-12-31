import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import { Prisma } from '@prisma/generated/client';

const prismaMock = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  trades: { findFirst: vi.fn(), create: vi.fn() },
  lastSeen: { findMany: vi.fn() },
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

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

/** seen: days since the item was last seen for sale. */
const ITEMS: Record<
  string,
  { iid: number; price: number | null; priceAge?: number; seen?: number }
> = {
  cheap: { iid: 1, price: 500, priceAge: 5, seen: 1 },
  cheapOldPrice: { iid: 2, price: 20_000, priceAge: 200, seen: 1 },
  cheapNotSeen: { iid: 3, price: 500, priceAge: 5, seen: 31 },
  cheapNeverSeen: { iid: 4, price: 500, priceAge: 5 },
  midRecentPrice: { iid: 5, price: 100_000, priceAge: 29, seen: 1 },
  midOldPrice: { iid: 6, price: 20_001, priceAge: 31, seen: 1 },
  expensive: { iid: 7, price: 100_001, priceAge: 1, seen: 1 },
  noPrice: { iid: 8, price: null, seen: 1 },
};

const lot = (tradeID: number, names: string[], instantBuy = 0) => ({
  tradeID,
  owner: 'abc***',
  wishList: '1m',
  instantBuy,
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
    { method: 'POST', headers: {}, body: { lang: 'en', tradeLots } } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );

  return res;
};

const savedTradeIds = () =>
  prismaMock.trades.create.mock.calls.map(([{ data }]) => data.trade_id).sort();

beforeEach(() => {
  vi.clearAllMocks();
  getManyItems.mockImplementation(async ({ name_image_id }: { name_image_id: string[][] }) =>
    Object.fromEntries(
      name_image_id.map(([name, imageId]) => [
        `${encodeURI(name.toLowerCase())}_${imageId}`,
        {
          internal_id: ITEMS[name].iid,
          price: {
            value: ITEMS[name].price,
            addedAt: ITEMS[name].price ? daysAgo(ITEMS[name].priceAge ?? 0).toJSON() : null,
          },
        },
      ])
    )
  );
  prismaMock.lastSeen.findMany.mockImplementation(async ({ where }) =>
    Object.values(ITEMS)
      .filter(
        ({ iid, seen }) =>
          where.type === 'sw' &&
          where.item_iid.in.includes(iid) &&
          seen !== undefined &&
          daysAgo(seen) >= where.lastSeen.gte
      )
      .map(({ iid }) => ({ item_iid: iid }))
  );
  prismaMock.trades.findFirst.mockResolvedValue(null);
  prismaMock.trades.create.mockImplementation(async ({ data }) => ({
    ...data,
    items: data.items.create,
  }));
});

describe('POST /api/v1/trades junk filter', () => {
  test.each(['cheap', 'cheapOldPrice', 'midRecentPrice'])(
    'does not save a trade with only %s',
    async (name) => {
      const res = await post([lot(1, [name])]);

      expect(res.statusCode).toBe(200);
      expect(savedTradeIds()).toEqual([]);
    }
  );

  test.each(['cheapNotSeen', 'cheapNeverSeen', 'midOldPrice', 'expensive', 'noPrice'])(
    'saves a trade with only %s',
    async (name) => {
      await post([lot(1, [name])]);

      expect(savedTradeIds()).toEqual([1]);
    }
  );

  test('one item that is not junk keeps the whole trade', async () => {
    await post([lot(1, ['cheap', 'midRecentPrice', 'expensive'])]);

    expect(savedTradeIds()).toEqual([1]);
    expect(prismaMock.trades.create.mock.calls[0][0].data.items.create).toHaveLength(3);
  });

  test('an instant buy does not keep a junk trade', async () => {
    await post([lot(1, ['cheap'], 5_000_000)]);

    expect(savedTradeIds()).toEqual([]);
  });

  test('filters each trade on its own and refreshes the last seen of every item', async () => {
    await post([lot(1, ['cheap']), lot(2, ['cheap', 'cheapNotSeen']), lot(3, ['expensive'])]);

    expect(savedTradeIds()).toEqual([2, 3]);

    const seenIids = prismaMock.$executeRaw.mock.calls.flatMap(([strings, ...values]) =>
      Prisma.sql(strings, ...values).values.filter((v): v is number => typeof v === 'number')
    );
    expect(seenIids).toEqual([1, 3, 7]);
  });

  test('skips the last seen query when no trade can be junk', async () => {
    await post([lot(1, ['expensive']), lot(2, ['cheap', 'noPrice'])]);

    expect(prismaMock.lastSeen.findMany).not.toHaveBeenCalled();
    expect(savedTradeIds()).toEqual([1, 2]);
  });
});
