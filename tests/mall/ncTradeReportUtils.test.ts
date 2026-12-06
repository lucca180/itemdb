import { describe, expect, it } from 'vitest';
import {
  buildLebronPVSuggestions,
  createReportItemFromSearch,
  createReportItemFromStaple,
  formatLebronSide,
  getBalanceStatus,
  getItemPVSuggestions,
  getPVErrorCode,
  isValidPV,
  NC_STAPLES,
  NC_TRADE_NOTES_MAX_LENGTH,
  NC_TRADE_SIDE_MAX_LENGTH,
  summarizeSideCaps,
  toApiTradePayload,
  upsertReportItem,
} from '@app/[locale]/mall/report/ncTradeReportUtils';
import { formatLebronItemName, normalizeLebronPV } from '@utils/item/ncTrades';
import type { ItemData } from '@types';

function makeMockNCItem(overrides?: Partial<ItemData>): ItemData {
  return {
    internal_id: 12345,
    item_id: 999,
    name: 'Dreamy Faerie Cloud Background',
    image: 'https://images.neopets.com/items/cloud.gif',
    slug: 'dreamy-faerie-cloud-background',
    ncValue: {
      minValue: 3,
      maxValue: 4,
      range: '3-4',
      addedAt: '2026-01-01T00:00:00.000Z',
      source: 'lebron',
    },
    ...overrides,
  } as ItemData;
}

describe('ncTradeReportUtils', () => {
  it('enforces Lebron PV rules: whole numbers >= 1, no decimals, no 0 or 0-1, no inverted ranges', () => {
    expect(isValidPV('1')).toBe(true);
    expect(isValidPV('1-2')).toBe(true);
    expect(isValidPV('10-12')).toBe(true);

    expect(getPVErrorCode('')).toBe('required');
    expect(getPVErrorCode('   ')).toBe('required');
    expect(getPVErrorCode('0')).toBe('min');
    expect(getPVErrorCode('0-1')).toBe('min');
    expect(getPVErrorCode('1-0')).toBe('min');
    expect(getPVErrorCode('0.5')).toBe('format');
    expect(getPVErrorCode('2+')).toBe('format');
    expect(getPVErrorCode('???')).toBe('format');
    expect(getPVErrorCode('4-2')).toBe('inverted');
    expect(isValidPV('0-1')).toBe(false);
    expect(isValidPV('4-2')).toBe(false);

    expect(normalizeLebronPV('02')).toBe('2');
    expect(normalizeLebronPV('2-2')).toBe('2');
    expect(normalizeLebronPV(' 1-2 ')).toBe('1-2');
  });

  it('excludes invalid "Custom" staple and never auto-fills personalValue', () => {
    expect(NC_STAPLES.some((s) => s.key === 'custom')).toBe(false);
    expect(NC_TRADE_NOTES_MAX_LENGTH).toBe(150);
    expect(NC_TRADE_SIDE_MAX_LENGTH).toBe(400);

    const fromDb = createReportItemFromSearch(makeMockNCItem());
    expect(fromDb.personalValue).toBe('');
    expect(fromDb.item?.internal_id).toBe(12345);

    const fromFreeText = createReportItemFromSearch('Brand New Capsule Item');
    expect(fromFreeText.personalValue).toBe('');
    expect(getItemPVSuggestions(fromFreeText)).toEqual([]);

    for (const staple of NC_STAPLES) {
      const fromStaple = createReportItemFromStaple(staple);
      expect(fromStaple.personalValue).toBe('');
    }
  });

  it('prefers live DB Lebron ncValue suggestions on resolved staples', () => {
    const sssStaple = NC_STAPLES.find((s) => s.key === 'sss')!;
    const sssWithDb = createReportItemFromStaple(sssStaple, {
      internal_id: 777,
      name: 'Styling Studio Supplies',
      image: 'https://images.neopets.com/items/mall_sss.gif',
      slug: 'styling-studio-supplies',
      ncValue: {
        minValue: 2,
        maxValue: 3,
        range: '2-3',
        addedAt: '2026-01-01T00:00:00.000Z',
        source: 'lebron',
      },
    });

    expect(sssWithDb.personalValue).toBe('');
    expect(sssWithDb.item?.internal_id).toBe(777);
    expect(getItemPVSuggestions(sssWithDb)).toEqual([
      { value: '2-3', kind: 'lebron', label: '2-3', primary: true },
      { value: '2', kind: 'literal', label: '2' },
      { value: '3', kind: 'literal', label: '3' },
    ]);
  });

  it('maps Lebron odd item names with parentheses automatically', () => {
    expect(formatLebronItemName('Ultimate Altador Cup Gear Pack (2019)')).toBe(
      'Ultimate Altador Cup Gear Pack 2019'
    );
    expect(formatLebronItemName('Ultimate Altador Cup Gear Pack (2022)')).toBe(
      'Ultimate Altador Cup Gear Pack 2022'
    );
    expect(
      formatLebronSide([
        {
          itemName: 'Ultimate Altador Cup Gear Pack (2019)',
          personalValue: '2-2',
          quantity: 1,
        },
      ])
    ).toBe('Ultimate Altador Cup Gear Pack 2019 (2)');
  });

  it('produces only item-specific PV suggestions from Lebron ranges', () => {
    expect(buildLebronPVSuggestions('3-4')).toEqual([
      { value: '3-4', kind: 'lebron', label: '3-4', primary: true },
      { value: '3', kind: 'literal', label: '3' },
      { value: '4', kind: 'literal', label: '4' },
    ]);

    expect(buildLebronPVSuggestions('2')).toEqual([
      { value: '2', kind: 'lebron', label: '2', primary: true },
    ]);

    expect(buildLebronPVSuggestions(null)).toEqual([]);
    expect(buildLebronPVSuggestions(undefined)).toEqual([]);
  });

  it('merges duplicate item additions by incrementing quantity', () => {
    const gbc = createReportItemFromStaple(NC_STAPLES[0]);
    const list1 = upsertReportItem([], gbc);
    const list2 = upsertReportItem(list1, createReportItemFromStaple(NC_STAPLES[0]));
    expect(list2).toHaveLength(1);
    expect(list2[0].quantity).toBe(2);
  });

  it('computes cap totals, balance status, and normalized Lebron API payload accurately', () => {
    const offered = [
      { ...createReportItemFromStaple(NC_STAPLES[0]), quantity: 2, personalValue: '01' },
      {
        ...createReportItemFromSearch(makeMockNCItem({ name: 'Garland', ncValue: null })),
        quantity: 1,
        personalValue: '1-2',
      },
    ];
    const received = [
      { ...createReportItemFromSearch(makeMockNCItem()), quantity: 1, personalValue: '3-4' },
    ];

    const offeredSummary = summarizeSideCaps(offered);
    const receivedSummary = summarizeSideCaps(received);
    expect(offeredSummary.label).toBe('3–4 caps');
    expect(receivedSummary.label).toBe('3–4 caps');
    expect(getBalanceStatus(offeredSummary, receivedSummary).key).toBe('balanced');

    expect(formatLebronSide(offered)).toBe('2x Gift Box Mystery Capsule (1) + Garland (1-2)');

    const payload = toApiTradePayload({
      offered,
      received,
      notes: 'a'.repeat(200),
      date: '2026-12-05',
    });
    expect(payload.notes).toHaveLength(150);
    expect(payload.date).toBe('2026-12-05');
    expect(payload.offered[0].personalValue).toBe('1');
    expect(payload.received[0].item?.internal_id).toBe(12345);
  });
});
