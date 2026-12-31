import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';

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
vi.mock('@utils/api/clientIp', () => ({
  getClientIp: (req: { headers: Record<string, string> }) => req.headers.ip,
}));
vi.mock('@utils/googleCloud', () => ({ CheckAuth: vi.fn() }));
vi.mock('@utils/item/imageId', () => ({ getImageId: (img: string) => img.split('/').pop() }));
vi.mock('@utils/utils', () => ({ shouldSkipTrade: () => false }));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems }));
vi.mock('@pages/api/v1/prices', () => ({ newCreatePriceProcessFlow: vi.fn() }));
vi.mock('@pages/api/v1/trades/autoPrice2', () => ({ autoPriceTrades2: vi.fn() }));

import handler from '@pages/api/v1/trades';
import {
  WAITING_TRADES,
  clearWaitingTrades,
  getDueTrades,
  holdTrade,
} from '@utils/trades/waitingTrades';

const MINUTE = 60 * 1000;

/** Names itemdb already knows. */
let knownItems: string[] = [];

const lot = (tradeID: number, names: string[], extra: object = {}) => ({
  tradeID,
  owner: 'abc***',
  wishList: '1m',
  instantBuy: 0,
  items: names.map((name, order) => ({
    name,
    img: `https://images.neopets.com/items/${name}.gif`,
    order,
    amount: 1,
  })),
  ...extra,
});

const post = async (tradeLots: unknown[], ip = '1.1.1.1') => {
  const res = {
    statusCode: 200,
    body: [] as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };

  await handler(
    {
      method: 'POST',
      headers: { ip },
      body: { lang: 'en', tradeLots },
    } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );

  return res;
};

const savedTrades = () => prismaMock.trades.create.mock.calls.map(([{ data }]) => data);
const savedTradeIds = () => savedTrades().map((trade) => trade.trade_id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  clearWaitingTrades();
  knownItems = ['known'];

  getManyItems.mockImplementation(async ({ name_image_id }: { name_image_id: string[][] }) =>
    Object.fromEntries(
      name_image_id
        .filter(([name]) => knownItems.includes(name))
        .map(([name, imageId]) => [
          `${encodeURI(name.toLowerCase())}_${imageId}`,
          { internal_id: name.length, price: { value: null, addedAt: null } },
        ])
    )
  );
  prismaMock.lastSeen.findMany.mockResolvedValue([]);
  prismaMock.trades.findFirst.mockResolvedValue(null);
  prismaMock.trades.create.mockImplementation(async ({ data }) => ({
    ...data,
    items: data.items.create,
  }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('trades with items itemdb does not know yet', () => {
  test('are saved by a later request, once the item exists', async () => {
    await post([lot(1, ['known', 'brand-new'])]);
    expect(savedTradeIds()).toEqual([]);

    knownItems.push('brand-new');
    vi.advanceTimersByTime(5 * MINUTE);
    await post([lot(2, ['known'])]);

    expect(savedTradeIds()).toEqual([2, 1]);

    // and only once
    vi.advanceTimersByTime(5 * MINUTE);
    await post([]);
    expect(savedTradeIds()).toEqual([2, 1]);
  });

  test('wait for the item queue before another try', async () => {
    await post([lot(1, ['brand-new'])]);

    knownItems.push('brand-new');
    vi.advanceTimersByTime(5 * MINUTE - 1);
    getManyItems.mockClear();
    await post([]);

    expect(getManyItems).not.toHaveBeenCalled();
    expect(savedTradeIds()).toEqual([]);
  });

  test('keep waiting while the item is still missing, up to 30 minutes', async () => {
    await post([lot(1, ['brand-new']), lot(2, ['stuck'])]);

    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(5 * MINUTE);
      await post([]);
    }
    expect(savedTradeIds()).toEqual([]);

    knownItems.push('brand-new');
    vi.advanceTimersByTime(5 * MINUTE);
    await post([]);
    expect(savedTradeIds()).toEqual([1]);

    knownItems.push('stuck');
    vi.advanceTimersByTime(5 * MINUTE);
    await post([]);
    expect(savedTradeIds()).toEqual([1]);
  });

  test('sending the trade again does not extend the wait', async () => {
    await post([lot(1, ['stuck'])]);
    vi.advanceTimersByTime(20 * MINUTE);
    await post([lot(1, ['stuck'])]);

    vi.advanceTimersByTime(11 * MINUTE);
    knownItems.push('stuck');
    await post([]);

    expect(savedTradeIds()).toEqual([]);
  });

  test('stop waiting when the trade is saved by a new report', async () => {
    await post([lot(1, ['brand-new'])]);

    knownItems.push('brand-new');
    vi.advanceTimersByTime(MINUTE);
    await post([lot(1, ['brand-new'])]);
    vi.advanceTimersByTime(5 * MINUTE);
    await post([]);

    expect(savedTradeIds()).toEqual([1]);
  });

  test('keep the ip of who sent them and stay out of the other response', async () => {
    await post([lot(1, ['brand-new'])], '1.1.1.1');

    knownItems.push('brand-new');
    vi.advanceTimersByTime(5 * MINUTE);
    const res = await post([lot(2, ['known'])], '2.2.2.2');

    expect(savedTrades().map((trade) => [trade.trade_id, trade.ip_address])).toEqual([
      [2, '2.2.2.2'],
      [1, '1.1.1.1'],
    ]);
    expect(res.body.map((entry: any) => entry.value.trade_id)).toEqual([2]);
  });
});

describe('waiting trades limits', () => {
  test('ignores trades past the cap', () => {
    for (let i = 0; i < WAITING_TRADES.MAX_TRADES + 10; i++) holdTrade(lot(i, ['a']), null);

    vi.advanceTimersByTime(5 * MINUTE);
    expect(getDueTrades()).toHaveLength(WAITING_TRADES.MAX_TRADES);
  });

  test('ignores huge trades and trades without a wishlist', () => {
    holdTrade(lot(1, ['a'.repeat(WAITING_TRADES.MAX_LOT_LENGTH)]), null);
    holdTrade(lot(2, ['a'], { wishList: null }), null);

    vi.advanceTimersByTime(5 * MINUTE);
    expect(getDueTrades()).toEqual([]);
  });

  test('gives each trade to a single request', () => {
    holdTrade(lot(1, ['a']), null);

    vi.advanceTimersByTime(5 * MINUTE);
    expect(getDueTrades()).toHaveLength(1);
    expect(getDueTrades()).toHaveLength(0);
  });
});
