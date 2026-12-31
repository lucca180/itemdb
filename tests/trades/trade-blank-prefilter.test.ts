import { beforeEach, describe, expect, test, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  items: { findMany: vi.fn() },
  trades: { findFirst: vi.fn(), updateMany: vi.fn() },
  feedbacks: { createMany: vi.fn(), findMany: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
}));

const getManyItems = vi.hoisted(() => vi.fn());
const processTradePrice = vi.hoisted(() => vi.fn());
const reportBackgroundError = vi.hoisted(() => vi.fn());
const metricsCount = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@sentry/nextjs', () => ({ metrics: { count: metricsCount } }));
vi.mock('@utils/prisma', () => ({ default: prismaMock }));
vi.mock('@utils/api/reportBackgroundError', () => ({ reportBackgroundError }));
vi.mock('@services/feedback/feedbackCommit', () => ({
  commitFeedbackDecision: vi.fn(),
  FeedbackCommitError: class extends Error {},
}));
vi.mock('@pages/api/v1/trades', () => ({ processTradePrice }));
vi.mock('@pages/api/v1/items/many', () => ({ getManyItems }));

import { autoPriceTrades2, closeConfirmedBlank } from '@pages/api/v1/trades/autoPrice2';
import { getTradeConfirmedBlank } from '@services/feedback/tradeAutoApprove';

const tradeRow = (wishlist: string, extra: object = {}) =>
  ({
    trade_id: 10,
    wishlist,
    instantBuy: null,
    hash: 'h',
    items: [
      { internal_id: 1, trade_id: 10, item_iid: 100, order: 0, amount: 1, price: null },
      { internal_id: 2, trade_id: 10, item_iid: 200, order: 1, amount: 1, price: null },
      { internal_id: 3, trade_id: 10, item_iid: 300, order: 2, amount: 1, price: null },
    ],
    ...extra,
  }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.TRADE_BLANK_PREFILTER;
  delete process.env.TRADE_PARSER_SUGGEST;
  prismaMock.items.findMany.mockResolvedValue([]);
  prismaMock.feedbacks.findMany.mockResolvedValue([]);
  prismaMock.$queryRaw.mockResolvedValue([]); // no canonical lot
  getManyItems.mockResolvedValue({});
});

describe('getTradeConfirmedBlank', () => {
  test('looks up the lot item names (raw trade items have none)', async () => {
    prismaMock.items.findMany.mockResolvedValueOnce([
      { internal_id: 100, name: 'Kacheek Plushie' },
      { internal_id: 200, name: 'Rubber Duck' },
      { internal_id: 300, name: 'Red Codestone' },
    ]);

    // names one of the items: may be its price (pt-5), so not confirmed
    await expect(getTradeConfirmedBlank(tradeRow('Kacheek 100M is auto'))).resolves.toBeNull();
    expect(prismaMock.items.findMany.mock.calls[0][0].where).toEqual({
      internal_id: { in: [100, 200, 300] },
    });
  });

  test('confirms a mixed lot total and a lot without any value', async () => {
    await expect(getTradeConfirmedBlank(tradeRow('9 mil'))).resolves.toBe('mixed lot total');
    await expect(getTradeConfirmedBlank(tradeRow('5 cool neggs'))).resolves.toBe('no np value');
  });
});

describe('closeConfirmedBlank', () => {
  test('closes a confirmed blank lot with every slot blank', async () => {
    await expect(closeConfirmedBlank(tradeRow('5 cool neggs'))).resolves.toBe(true);

    const [closed] = processTradePrice.mock.calls[0];
    expect(closed.trade_id).toBe(10);
    expect(closed.items.map((i: any) => i.price)).toEqual([null, null, null]);
    expect(metricsCount).toHaveBeenCalledWith('trade.blank_prefilter', 1, {
      attributes: { reason: 'no np value' },
    });
  });

  test('leaves anything else in the queue', async () => {
    await expect(closeConfirmedBlank(tradeRow('17.5 please'))).resolves.toBe(false);
    expect(processTradePrice).not.toHaveBeenCalled();
  });

  test('does nothing when disabled', async () => {
    process.env.TRADE_BLANK_PREFILTER = 'off';

    await expect(closeConfirmedBlank(tradeRow('5 cool neggs'))).resolves.toBe(false);
    expect(prismaMock.items.findMany).not.toHaveBeenCalled();
    expect(processTradePrice).not.toHaveBeenCalled();
  });

  test('reports a failure without breaking the auto pricer batch', async () => {
    processTradePrice.mockRejectedValueOnce(new Error('boom'));

    await expect(closeConfirmedBlank(tradeRow('5 cool neggs'))).resolves.toBe(false);
    expect(reportBackgroundError).toHaveBeenCalledWith(expect.any(Error), {
      task: 'trade.blankPrefilter',
      tags: { trade_id: 10 },
      data: { trade_id: 10 },
    });
  });
});

describe('autoPriceTrades2 with a similar mixed lot', () => {
  const newLot = (wishlist: string) => {
    const trade = tradeRow(wishlist, { itemsCount: 3, isAllItemsEqual: false });
    trade.items.forEach((i: any) => (i.addedAt = new Date('2026-12-20T00:00:00Z')));
    return trade;
  };

  const similarLot = (prices: (number | null)[]) => ({
    trade_id: 5,
    items: prices.map((price, order) => ({ order, price, amount: 1, item_iid: 900 + order })),
  });

  const suggestions = () => prismaMock.feedbacks.createMany.mock.calls[0][0].data;

  test('a blank similar lot does not close a lot the parser abstains on', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(similarLot([null, null, null]));

    await autoPriceTrades2([newLot('stamps 5m each, rest free')]);

    expect(prismaMock.trades.findFirst).toHaveBeenCalledTimes(1);
    expect(processTradePrice).not.toHaveBeenCalled();
    // not suggested nor marked as processed: it stays in the pricing queue
    expect(suggestions()).toEqual([]);
    expect(prismaMock.trades.updateMany.mock.calls[0][0].where.trade_id.in).toEqual([]);
  });

  test('a blank similar lot still closes a lot the guidelines leave blank', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(similarLot([null, null, null]));

    await autoPriceTrades2([newLot('9 mil')]);

    expect(processTradePrice).toHaveBeenCalledTimes(1);
    const [closed] = processTradePrice.mock.calls[0];
    expect(closed.items.map((i: any) => i.price)).toEqual([null, null, null]);
    expect(suggestions()).toEqual([]);
  });

  test('a priced similar lot still becomes a suggestion', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(similarLot([50e6, 50e6, 50e6]));

    await autoPriceTrades2([newLot('50m each')]);

    expect(processTradePrice).not.toHaveBeenCalled();
    const [suggestion] = suggestions();
    expect(suggestion.subject_id).toBe(10);
    const { auto_ref, content } = JSON.parse(suggestion.json);
    expect(auto_ref).toBe(5);
    expect(content.trade.items.map((i: any) => i.price)).toEqual([50e6, 50e6, 50e6]);
  });
});

describe('autoPriceTrades2 with the wishlist parser', () => {
  const lot = (wishlist: string, extra: object = {}) =>
    tradeRow(wishlist, {
      itemsCount: 1,
      isAllItemsEqual: true,
      auto_ignore_pricing: false,
      addedAt: new Date(),
      items: [
        {
          internal_id: 1,
          trade_id: 10,
          item_iid: 100,
          order: 0,
          amount: 1,
          price: null,
          addedAt: new Date(),
        },
      ],
      ...extra,
    });

  const similar = (price: number | null) =>
    prismaMock.trades.findFirst.mockResolvedValue({
      trade_id: 5,
      items: [{ order: 0, price, amount: 1, item_iid: 100 }],
    });

  const suggested = () =>
    prismaMock.feedbacks.createMany.mock.calls[0][0].data.map((f: any) => {
      const { auto_ref, parser_price, content } = JSON.parse(f.json);
      return { auto_ref, parser_price, prices: content.trade.items.map((i: any) => i.price) };
    });

  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  test.each([
    ['is blank', null],
    ['has another price', 12e6],
  ])('its price replaces the copy when the similar lot %s', async (_, price) => {
    similar(price);
    await autoPriceTrades2([lot('40m obo')]);
    expect(suggested()).toEqual([{ parser_price: true, prices: [40e6] }]);
    expect(processTradePrice).not.toHaveBeenCalled();
  });

  test('keeps the similar lot as the reference when both agree', async () => {
    similar(40e6);
    await autoPriceTrades2([lot('40m obo')]);
    expect(suggested()).toEqual([{ auto_ref: 5, prices: [40e6] }]);
  });

  test('keeps the copy when the parser reads no price', async () => {
    similar(70e6);
    await autoPriceTrades2([lot('70 mili')]);
    expect(suggested()).toEqual([{ auto_ref: 5, prices: [70e6] }]);
  });

  test('suggests a price without a similar lot, banned wishlists included', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(null);
    await autoPriceTrades2([lot('40m obo'), lot('35m or 7 cool neggs')]);
    expect(suggested()).toEqual([
      { parser_price: true, prices: [40e6] },
      { parser_price: true, prices: [35e6] },
    ]);
    expect(prismaMock.trades.findFirst).toHaveBeenCalledTimes(1);
  });

  test.each([
    [
      'is not sure',
      'Emptying the safe! All the rare toys will be for sale. ~ 110m (pure/cool negg)',
    ],
    ['often misreads it', 'have 56 super neggs only taking old bd items worth 191m or more'],
  ])('leaves the lot to people when the parser %s', async (_, wishlist) => {
    prismaMock.trades.findFirst.mockResolvedValue(null);
    await autoPriceTrades2([lot(wishlist)]);
    expect(suggested()).toEqual([]);
    expect(processTradePrice).not.toHaveBeenCalled();
  });

  test('keeps the copy when the parser is not sure of another price', async () => {
    similar(70e6);
    await autoPriceTrades2([lot('Around 30m. Looking for r99s not in my gallery please. =)')]);
    expect(suggested()).toEqual([{ auto_ref: 5, prices: [70e6] }]);
  });

  test('suggests a high confidence price', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(null);
    await autoPriceTrades2([lot('8-10m')]);
    expect(suggested()).toEqual([{ parser_price: true, prices: [8e6] }]);
  });

  test('lists go by slot order, whatever the order of the rows', async () => {
    prismaMock.trades.findFirst.mockResolvedValue(null);
    const trade = tradeRow('10m | 5m | nm', {
      itemsCount: 3,
      isAllItemsEqual: false,
      addedAt: new Date(),
    });
    trade.items.reverse();
    await autoPriceTrades2([trade]);
    expect(suggested()).toEqual([{ parser_price: true, prices: [null, 5e6, 10e6] }]);
  });

  test.each([
    ['was already rejected', { auto_ignore_pricing: true }],
    ['is too old to count for prices', { addedAt: daysAgo(70) }],
  ])('leaves the lot to people when it %s', async (_, extra) => {
    prismaMock.trades.findFirst.mockResolvedValue(null);
    await autoPriceTrades2([lot('40m obo', extra)]);
    expect(suggested()).toEqual([]);
    expect(processTradePrice).not.toHaveBeenCalled();
  });

  test('falls back to the similar lot when disabled or failing', async () => {
    similar(12e6);
    process.env.TRADE_PARSER_SUGGEST = 'off';
    await autoPriceTrades2([lot('40m obo')]);
    expect(suggested()).toEqual([{ auto_ref: 5, prices: [12e6] }]);

    delete process.env.TRADE_PARSER_SUGGEST;
    prismaMock.feedbacks.createMany.mockClear();
    prismaMock.items.findMany.mockRejectedValue(new Error('boom'));
    await autoPriceTrades2([lot('40m obo')]);
    expect(suggested()).toEqual([{ auto_ref: 5, prices: [12e6] }]);
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ task: 'trade.parserSuggest' })
    );
  });
});
