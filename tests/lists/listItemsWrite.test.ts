import { describe, expect, test, vi, beforeEach } from 'vitest';
import type { ListItemInfo } from '@types';
import {
  applyDynamicItemChanges,
  getInvalidItemUpdate,
  hideItems,
  updateItems,
  upsertItems,
} from '@services/list/listItemsWrite';

const mockCountSql = vi.fn();
const mockTransaction = vi.fn();
const mockUpdateMany = vi.fn();
const mockDeleteMany = vi.fn();
const mockCreateMany = vi.fn();
const mockUserListUpdate = vi.fn();
const mockExecuteRaw = vi.fn();

vi.mock('@utils/prisma', () => ({
  default: {
    $transaction: (...args: unknown[]) => mockTransaction(...args),
  },
}));

vi.mock('@services/list/listCount', () => ({
  countSql: (...args: unknown[]) => mockCountSql(...args),
}));

vi.mock('@services/list/listItemsV2Cache', () => ({
  invalidateListItemIds: vi.fn(),
}));

describe('listItemsWrite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCountSql.mockResolvedValue(1);
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      const tx = {
        listItems: {
          updateMany: mockUpdateMany,
          deleteMany: mockDeleteMany,
          createMany: mockCreateMany,
        },
        userList: { update: mockUserListUpdate },
        $executeRaw: mockExecuteRaw,
      };
      return fn(tx);
    });
  });

  const sqlText = (query: { strings: readonly string[] }) => query.strings.join('?');

  test('upsertItems is a no-op when there are no items', async () => {
    expect(await upsertItems(10, [])).toBeNull();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  test('upsertItems only overwrites capValue/amount when provided', async () => {
    await upsertItems(10, [
      { item_iid: '1', capValue: '5', amount: '3', imported: true },
      { item_iid: '2', capValue: undefined, amount: '4', imported: true },
      { item_iid: '3', capValue: undefined, amount: undefined, imported: false },
      { item_iid: '4', capValue: '', amount: undefined, imported: false },
    ]);

    expect(mockExecuteRaw).toHaveBeenCalledTimes(3);
    const [full, amountOnly, none] = mockExecuteRaw.mock.calls.map(([q]) => q);

    expect(sqlText(full)).toContain('capValue = VALUES(capValue)');
    expect(sqlText(full)).toContain('amount = VALUES(amount)');
    expect(full.values).toEqual([10, 1, 5, 3, true]);

    expect(sqlText(amountOnly)).not.toContain('capValue = VALUES(capValue)');
    expect(sqlText(amountOnly)).toContain('amount = VALUES(amount)');
    expect(amountOnly.values).toEqual([10, 2, 0, 4, true]);

    expect(sqlText(none)).not.toContain('capValue = VALUES(capValue)');
    expect(sqlText(none)).not.toContain('amount = VALUES(amount)');
    expect(none.values).toEqual([10, 3, 0, 1, false, 10, 4, 0, 1, false]);

    expect(mockCountSql).toHaveBeenCalledWith(10, expect.any(Object));
  });

  test('upsertItems adds provided amounts to existing rows with addAmounts', async () => {
    await upsertItems(
      10,
      [
        { item_iid: '1', capValue: undefined, amount: '3', imported: true },
        { item_iid: '2', capValue: undefined, amount: undefined, imported: true },
      ],
      { addAmounts: true }
    );

    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    const [withAmount, withoutAmount] = mockExecuteRaw.mock.calls.map(([q]) => q);

    expect(sqlText(withAmount)).toContain('amount = LEAST(amount + VALUES(amount), ?)');
    expect(withAmount.values).toEqual([10, 1, 0, 3, true, 2_147_483_647]);
    expect(sqlText(withoutAmount)).not.toContain('amount =');
  });

  test('hideItems updates items, touches list and recounts', async () => {
    mockUpdateMany.mockResolvedValue({ count: 2 });
    mockUserListUpdate.mockResolvedValue({});

    await hideItems(10, [1, 2]);

    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { list_id: 10, item_iid: { in: [1, 2] } },
      data: { isHidden: true },
    });
    expect(mockUserListUpdate).toHaveBeenCalled();
    expect(mockCountSql).toHaveBeenCalledWith(10, expect.any(Object));
  });

  test('applyDynamicItemChanges runs writes and count in one transaction', async () => {
    mockCreateMany.mockResolvedValue({ count: 1 });

    await applyDynamicItemChanges(5, {
      create: [{ list_id: 5, item_iid: 99 }],
    });

    expect(mockCreateMany).toHaveBeenCalledWith({
      data: [{ list_id: 5, item_iid: 99 }],
      skipDuplicates: true,
    });
    expect(mockCountSql).toHaveBeenCalledWith(5, expect.any(Object));
  });

  test('applyDynamicItemChanges is a no-op when there are no changes', async () => {
    await applyDynamicItemChanges(5, {});

    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockCountSql).not.toHaveBeenCalled();
  });

  test('applyDynamicItemChanges retries on P2034 write conflicts', async () => {
    const conflict = Object.assign(new Error('write conflict'), { code: 'P2034' });
    mockTransaction
      .mockRejectedValueOnce(conflict)
      .mockImplementationOnce(async (fn: (tx: unknown) => unknown) => {
        const tx = {
          listItems: {
            updateMany: mockUpdateMany,
            deleteMany: mockDeleteMany,
            createMany: mockCreateMany,
          },
          userList: { update: mockUserListUpdate },
          $executeRaw: vi.fn(),
        };
        return fn(tx);
      });
    mockCreateMany.mockResolvedValue({ count: 1 });

    await applyDynamicItemChanges(5, {
      create: [{ list_id: 5, item_iid: 99 }],
    });

    expect(mockTransaction).toHaveBeenCalledTimes(2);
    expect(mockCreateMany).toHaveBeenCalledWith({
      data: [{ list_id: 5, item_iid: 99 }],
      skipDuplicates: true,
    });
  });

  describe('updateItems', () => {
    const asItems = (items: Record<string, unknown>[]) => items as unknown as ListItemInfo[];

    test('sends one UPDATE joined to the payload, scoped to the list', async () => {
      await updateItems(
        10,
        asItems([
          {
            internal_id: 1,
            capValue: null,
            order: 3,
            isHighlight: true,
            isHidden: false,
            amount: 2,
            seriesStart: '2026-12-01',
            seriesEnd: '2026-12-11T18:00:00.000Z',
          },
          { internal_id: 2, order: 4, seriesStart: '', seriesEnd: null },
          { internal_id: 3, capValue: 99 },
        ])
      );

      expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
      const [query] = mockExecuteRaw.mock.calls[0];
      expect(sqlText(query)).toContain('JSON_TABLE(?');
      expect(sqlText(query)).toContain('WHERE l.list_id = ?');
      expect(query.values[1]).toBe(10);

      expect(JSON.parse(query.values[0])).toEqual([
        {
          internal_id: 1,
          capValue: null,
          order: 3,
          isHighlight: true,
          isHidden: false,
          amount: 2,
          seriesStart: '2026-12-01 18:00:00',
          seriesEnd: '2026-12-11 18:00:00',
        },
        // empty or null series dates clear them
        { internal_id: 2, order: 4, seriesStart: null, seriesEnd: null },
        // fields left out stay out, series dates included, so the UPDATE keeps their value
        { internal_id: 3, capValue: 99 },
      ]);

      expect(mockCountSql).toHaveBeenCalledWith(10, expect.any(Object));
    });

    test('does nothing for an empty payload', async () => {
      await updateItems(10, []);
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    test('rejects an invalid payload before touching the database', async () => {
      await expect(updateItems(10, asItems([{ internal_id: 1, order: 'abc' }]))).rejects.toThrow(
        'order of 1 must be an integer or null'
      );
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    test.each([
      [{ internal_id: 0 }, 'internal_id must be a positive integer'],
      [{ internal_id: '1' }, 'internal_id must be a positive integer'],
      [{ internal_id: 1, capValue: 1.5 }, 'capValue of 1 must be an integer or null'],
      [{ internal_id: 1, order: 99_999_999_999 }, 'order of 1 must be an integer or null'],
      [{ internal_id: 1, amount: null }, 'amount of 1 must be an integer'],
      [{ internal_id: 1, amount: '3' }, 'amount of 1 must be an integer'],
      [{ internal_id: 1, isHidden: 'true' }, 'isHidden of 1 must be a boolean'],
      [{ internal_id: 1, isHighlight: 1 }, 'isHighlight of 1 must be a boolean'],
      [{ internal_id: 1, seriesStart: '2026-13-45' }, 'seriesStart of 1 must be a valid date'],
      [{ internal_id: 1, seriesEnd: 20261212 }, 'seriesEnd of 1 must be a valid date'],
    ])('getInvalidItemUpdate(%o) explains the problem', (item, message) => {
      expect(getInvalidItemUpdate(asItems([item]))).toBe(message);
    });

    test('getInvalidItemUpdate accepts nulls and missing fields', () => {
      expect(
        getInvalidItemUpdate(
          asItems([
            { internal_id: 1 },
            { internal_id: 2, capValue: null, order: null, seriesStart: null, seriesEnd: '' },
          ])
        )
      ).toBeNull();
    });
  });
});
