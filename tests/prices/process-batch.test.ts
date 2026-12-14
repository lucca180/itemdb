import { describe, expect, test, vi, beforeEach } from 'vitest';

vi.mock('@utils/prisma', () => ({
  default: {
    $queryRaw: vi.fn(),
  },
}));

import prisma from '@utils/prisma';
import {
  countReasons,
  getPriceHistories,
  groupHistoryByItem,
  MAX_PROCESS_IDS,
  parseProcessIds,
  PRICE_HISTORY_LIMIT,
} from '@utils/prices/process-batch';

const queryRaw = prisma.$queryRaw as unknown as ReturnType<typeof vi.fn>;

const row = (
  item_iid: number,
  internal_id: number,
  day: number,
  price: string | number = 1000
) => ({
  internal_id,
  item_iid,
  price,
  addedAt: new Date(Date.UTC(2026, 0, day)),
  noInflation_id: null,
  manual_check: null,
});

describe('parseProcessIds', () => {
  test('missing ids means the queue query path', () => {
    expect(parseProcessIds(undefined)).toBeNull();
    expect(parseProcessIds(null)).toBeNull();
  });

  test('accepts positive integers, numeric strings, and dedupes', () => {
    expect(parseProcessIds([3, '5', 3, 7])).toEqual([3, 5, 7]);
  });

  test('rejects anything that is not a non-empty list of positive integers', () => {
    expect(parseProcessIds([])).toBe('invalid');
    expect(parseProcessIds('1,2')).toBe('invalid');
    expect(parseProcessIds([1, 0])).toBe('invalid');
    expect(parseProcessIds([1, -2])).toBe('invalid');
    expect(parseProcessIds([1.5])).toBe('invalid');
    expect(parseProcessIds(['abc'])).toBe('invalid');
    expect(parseProcessIds([''])).toBe('invalid');
    expect(parseProcessIds(Array.from({ length: MAX_PROCESS_IDS + 1 }, (_, i) => i + 1))).toBe(
      'invalid'
    );
  });
});

describe('countReasons', () => {
  test('counts items per reason', () => {
    expect(
      countReasons({
        1: 'not_enough_data',
        2: 'awaiting_confirmation',
        3: 'not_enough_data',
        4: 'error',
      })
    ).toEqual({ not_enough_data: 2, awaiting_confirmation: 1, error: 1 });
  });

  test('empty when nothing was skipped', () => {
    expect(countReasons({})).toEqual({});
  });
});

describe('groupHistoryByItem', () => {
  test('groups by item newest first, keeps items without history, ignores unknown items', () => {
    const map = groupHistoryByItem(
      [10, 20, 30],
      [row(10, 1, 1), row(10, 3, 5), row(20, 2, 3), row(10, 4, 2), row(99, 5, 9)]
    );

    expect(map.get(10)!.map((x) => x.internal_id)).toEqual([3, 4, 1]);
    expect(map.get(20)!.map((x) => x.internal_id)).toEqual([2]);
    expect(map.get(30)).toEqual([]);
    expect(map.has(99)).toBe(false);
  });

  test('normalizes driver values to the shape the price rules expect', () => {
    const map = groupHistoryByItem(
      [10],
      [
        {
          internal_id: 7,
          item_iid: 10,
          price: '12500',
          addedAt: '2026-01-02T00:00:00.000Z',
          noInflation_id: 3,
          manual_check: 'inflation',
        },
      ]
    );

    const [entry] = map.get(10)!;
    expect(entry.price.toNumber()).toBe(12500);
    expect(entry.addedAt).toBeInstanceOf(Date);
    expect(entry.addedAt.toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(entry.noInflation_id).toBe(3);
    expect(entry.manual_check).toBe('inflation');
  });

  test('caps each item at PRICE_HISTORY_LIMIT entries', () => {
    const rows = Array.from({ length: PRICE_HISTORY_LIMIT + 5 }, (_, i) => row(10, i + 1, i + 1));
    const list = groupHistoryByItem([10], rows).get(10)!;

    expect(list).toHaveLength(PRICE_HISTORY_LIMIT);
    expect(list[0].internal_id).toBe(PRICE_HISTORY_LIMIT + 5);
  });
});

describe('getPriceHistories', () => {
  beforeEach(() => {
    queryRaw.mockReset();
  });

  test('does not query when there are no items', async () => {
    const map = await getPriceHistories([]);

    expect(map.size).toBe(0);
    expect(queryRaw).not.toHaveBeenCalled();
  });

  test('one UNION ALL query with a LIMIT per item', async () => {
    queryRaw.mockResolvedValue([row(10, 1, 1), row(20, 2, 2)]);

    const map = await getPriceHistories([10, 20]);

    expect(queryRaw).toHaveBeenCalledTimes(1);
    const sql = queryRaw.mock.calls[0][0];
    expect(sql.sql.match(/UNION ALL/g)).toHaveLength(1);
    expect(sql.sql.match(/LIMIT \?/g)).toHaveLength(2);
    expect(sql.values).toEqual([10, PRICE_HISTORY_LIMIT, 20, PRICE_HISTORY_LIMIT]);
    expect(map.get(10)!.map((x) => x.internal_id)).toEqual([1]);
    expect(map.get(20)!.map((x) => x.internal_id)).toEqual([2]);
  });
});
