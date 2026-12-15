import { describe, expect, test, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('EVENT_MODE', 'false');
});

vi.mock('@utils/prisma', () => ({
  default: {
    itemPrices: {
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock('@services/ActionLogService', () => ({
  LogService: {
    createLog: vi.fn(),
  },
}));

import { LogService } from '@services/ActionLogService';
import {
  canAutoApprove,
  getAutoApproveOwnerNeed,
  getPriceDayRange,
  handleInflation,
  PRICING,
  shouldUpdatePrice,
} from '@utils/prices/process-helpers';
import type { PriceSignals } from '@utils/prices/pricing3';

const latestDate = new Date('2026-01-20T00:00:00.000Z');
const dayMs = 24 * 60 * 60 * 1000;

const price = (value: number) => ({ toNumber: () => value });

const historyEntry = (
  value: number,
  daysAgo: number,
  overrides: Partial<{
    internal_id: number;
    noInflation_id: number | null;
    manual_check: string | null;
  }> = {}
) => ({
  addedAt: new Date(latestDate.getTime() - daysAgo * dayMs),
  price: price(value),
  noInflation_id: overrides.noInflation_id ?? null,
  internal_id: overrides.internal_id ?? daysAgo,
  manual_check: overrides.manual_check ?? null,
});

const strongSignals = (overrides: Partial<PriceSignals> = {}): PriceSignals => ({
  sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE + 0.15,
  owners: 30,
  ownerMin: 15,
  maxShare: PRICING.AUTO_APPROVE_MAX_SHARE / 2,
  ...overrides,
});

const inflationHistory = [
  historyEntry(260_000, 12, { internal_id: 42 }),
  historyEntry(100_000, 20),
  historyEntry(100_000, 30),
  historyEntry(200_000, 40),
  historyEntry(100_000, 50),
] as any;

describe('process price z-score rules', () => {
  test('price for small prices', () => {
    const priceHistory = [
      historyEntry(4_000, 4, { internal_id: 1 }),
      historyEntry(4_700, 30),
      historyEntry(3_640, 40),
      historyEntry(4_000, 50),
      historyEntry(3_580, 60),
    ] as any;

    expect(shouldUpdatePrice({ latestDate, priceHistory, priceValue: 5000 }).update).toBe(true);
  });

  test('price when the old price was already abnormal but the new price is still unusual', () => {
    const priceHistory = [
      historyEntry(14_000_000, 4, { internal_id: 1 }),
      historyEntry(47_000_000, 30),
      historyEntry(36_400_000, 40),
      historyEntry(43_000_000, 50),
      historyEntry(35_800_000, 60),
    ] as any;

    expect(shouldUpdatePrice({ latestDate, priceHistory, priceValue: 3_500_000 }).update).toBe(
      true
    );
  });

  test('skip when the old price was already abnormal but the new price is still little unusual', () => {
    const priceHistory = [
      historyEntry(103_000, 3, { internal_id: 1 }),
      historyEntry(100_000, 20),
      historyEntry(102_000, 30),
      historyEntry(98_000, 40),
      historyEntry(101_000, 50),
    ] as any;

    expect(shouldUpdatePrice({ latestDate, priceHistory, priceValue: 104_000 }).update).toBe(false);
  });

  test('still ignores recent small changes near the historical normal', () => {
    const priceHistory = [
      historyEntry(100_500, 3, { internal_id: 1 }),
      historyEntry(100_000, 20),
      historyEntry(102_000, 30),
      historyEntry(98_000, 40),
      historyEntry(101_000, 50),
    ] as any;

    expect(shouldUpdatePrice({ latestDate, priceHistory, priceValue: 101_000 }).update).toBe(false);
  });

  test('always replaces a 0 (unknown) current price', () => {
    const priceHistory = [
      historyEntry(0, 2, { internal_id: 1 }),
      historyEntry(100_000, 20),
      historyEntry(102_000, 30),
      historyEntry(98_000, 40),
      historyEntry(101_000, 50),
    ] as any;

    expect(shouldUpdatePrice({ latestDate, priceHistory, priceValue: 100_500 })).toEqual({
      update: true,
    });
  });

  test('skips inflation if its too close from previous outlier', async () => {
    const priceHistory = [
      historyEntry(300_000, 12, { internal_id: 42 }),
      historyEntry(100_000, 20),
      historyEntry(100_000, 30),
      historyEntry(200_000, 40),
      historyEntry(100_000, 50),
    ] as any;

    const newPriceData = { price: 351_000 } as any;
    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue: 351_000,
      newPriceData,
    });

    expect(result.msg).toBe(null);
    expect(result.isManualCheck).toBe(false);
  });

  test('detects inflation without requiring movement away from the previous outlier', async () => {
    const newPriceData = { price: 351_000 } as any;
    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(true);
    expect(result.newPriceData.noInflation_id).toBe(42);
  });
});

describe('one price per day hard stop', () => {
  // real case (item 7953): different days in UTC, both on Nov 5 in Neopian time
  const addedAt = new Date('2026-11-05T11:12:00.000Z');
  const sameNeopianDay = new Date('2026-11-06T00:50:00.000Z');

  const entry = (value: number, date: Date, overrides: Record<string, unknown> = {}) => ({
    addedAt: date,
    price: price(value),
    noInflation_id: null,
    internal_id: date.getTime(),
    manual_check: null,
    ...overrides,
  });

  const zScoreHistory = (overrides: Record<string, unknown> = {}) =>
    [
      entry(230_000, addedAt, { noInflation_id: 7, ...overrides }),
      entry(100_000, new Date('2026-10-20T12:00:00.000Z')),
      entry(110_000, new Date('2026-10-10T12:00:00.000Z')),
      entry(105_000, new Date('2026-10-01T12:00:00.000Z')),
      entry(95_000, new Date('2026-09-20T12:00:00.000Z')),
    ] as any;

  const legacyHistory = (overrides: Record<string, unknown> = {}) =>
    [entry(230_000, addedAt, overrides)] as any;

  test.each([
    ['z-score + pending check', zScoreHistory({ manual_check: 'inflation' }), false],
    ['z-score + force', zScoreHistory(), true],
    ['legacy + pending check', legacyHistory({ manual_check: 'inflation' }), false],
    ['legacy + force', legacyHistory(), true],
  ])('blocks a second price on the same Neopian day: %s', (_, priceHistory, forceMode) => {
    expect(
      shouldUpdatePrice({
        latestDate: sameNeopianDay,
        priceHistory,
        priceValue: 96_000,
        forceMode,
      })
    ).toEqual({ update: false, reason: 'same_day_update' });
  });

  test('allows force mode when the UTC day matches but the Neopian day does not', () => {
    // Jul 20 23:02 -> Jul 21 15:00 in Neopian time
    const first = new Date('2026-07-21T06:02:00.000Z');
    const second = new Date('2026-07-21T22:00:00.000Z');

    const priceHistory = [
      entry(650_000, first),
      entry(600_000, new Date('2026-07-10T12:00:00.000Z')),
      entry(610_000, new Date('2026-07-01T12:00:00.000Z')),
      entry(590_000, new Date('2026-06-20T12:00:00.000Z')),
      entry(620_000, new Date('2026-06-10T12:00:00.000Z')),
    ] as any;

    expect(
      shouldUpdatePrice({
        latestDate: second,
        priceHistory,
        priceValue: 700_000,
        forceMode: true,
      }).update
    ).toBe(true);
  });

  test.each([
    // PST (UTC-8), the day after the DST change
    ['2026-11-05T11:12:00.000Z', '2026-11-05T08:00:00.000Z', '2026-11-06T07:59:59.999Z'],
    // PDT (UTC-7)
    ['2026-07-21T06:02:00.000Z', '2026-07-20T07:00:00.000Z', '2026-07-21T06:59:59.999Z'],
  ])('getPriceDayRange(%s) covers the whole Neopian day', (date, gte, lte) => {
    const range = getPriceDayRange(new Date(date));

    expect(range.gte.toISOString()).toBe(gte);
    expect(range.lte.toISOString()).toBe(lte);
  });
});

describe('canAutoApprove', () => {
  test('passes with strong signals', () => {
    expect(canAutoApprove(strongSignals())).toBe(true);
  });

  test('fails without signals', () => {
    expect(canAutoApprove(undefined)).toBe(false);
  });

  test('fails when sourceScore is below threshold', () => {
    expect(
      canAutoApprove(strongSignals({ sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE - 0.05 }))
    ).toBe(false);
  });

  test('fails when owners are below ownerMin + EXTRA', () => {
    const ownerMin = 10;
    const ownerNeed = getAutoApproveOwnerNeed(ownerMin);
    expect(ownerNeed).toBe(ownerMin + PRICING.AUTO_APPROVE_OWNER_EXTRA);
    expect(
      canAutoApprove(
        strongSignals({
          ownerMin,
          owners: ownerNeed - 1,
        })
      )
    ).toBe(false);
  });

  test('requires exactly ownerMin + EXTRA owners', () => {
    const ownerMin = 3;
    const ownerNeed = getAutoApproveOwnerNeed(ownerMin);
    expect(ownerNeed).toBe(ownerMin + PRICING.AUTO_APPROVE_OWNER_EXTRA);

    expect(canAutoApprove(strongSignals({ owners: ownerNeed, ownerMin }))).toBe(true);
    expect(canAutoApprove(strongSignals({ owners: ownerNeed - 1, ownerMin }))).toBe(false);
  });

  test('fails when maxShare is above threshold', () => {
    expect(canAutoApprove(strongSignals({ maxShare: PRICING.AUTO_APPROVE_MAX_SHARE + 0.05 }))).toBe(
      false
    );
  });

  test('fails under forceMode', () => {
    expect(canAutoApprove(strongSignals(), true)).toBe(false);
  });
});

describe('handleInflation auto-approve', () => {
  beforeEach(() => {
    vi.mocked(LogService.createLog).mockClear();
  });

  test('auto-approves inflation with strong ssw/sw signals', async () => {
    const signals = strongSignals({
      sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE + 0.17,
    });
    const newPriceData = { price: 351_000, item_iid: 7 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBe(42);
    expect(LogService.createLog).toHaveBeenCalledWith(
      'inflationAutoApprove',
      expect.objectContaining({
        newPrice: 351_000,
        oldPrice: 260_000,
        ...signals,
      }),
      '7'
    );
  });

  test('auto-approves expensive items backed by trade/auction-sold', async () => {
    const signals = strongSignals({ sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE });
    const newPriceData = { price: 351_000, item_iid: 9 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
    });

    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBe(42);
  });

  test('keeps manual check when usershop dominates sourceScore', async () => {
    const signals = strongSignals({
      sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE - 0.35,
    });
    const newPriceData = { price: 351_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(true);
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('keeps manual check for auction-only sourceScore', async () => {
    const signals = strongSignals({
      sourceScore: PRICING.AUTO_APPROVE_SOURCE_SCORE - 0.05,
    });
    const newPriceData = { price: 351_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
    });

    expect(result.isManualCheck).toBe(true);
  });

  test('keeps manual check when a single point concentrates weight', async () => {
    const signals = strongSignals({
      maxShare: PRICING.AUTO_APPROVE_MAX_SHARE + 0.15,
    });
    const newPriceData = { price: 351_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
    });

    expect(result.isManualCheck).toBe(true);
  });

  test('never auto-approves under forceMode', async () => {
    const signals = strongSignals();
    const newPriceData = { price: 351_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory: inflationHistory,
      priceValue: 351_000,
      newPriceData,
      signals,
      forceMode: true,
    });

    expect(result.isManualCheck).toBe(true);
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('legacy path always stays manual even with strong signals', async () => {
    const oldPrice = 100_000;
    // Legacy inflation needs CV >= 50 (or >= 75); 3x guarantees CV == 50 with 2 samples.
    const priceValue = oldPrice * 3;
    expect(priceValue - oldPrice).toBeGreaterThanOrEqual(PRICING.MIN_INFLATION_DIFF);

    const priceHistory = [
      historyEntry(oldPrice, 12, { internal_id: 42 }),
      historyEntry(95_000, 20),
      historyEntry(90_000, 30),
    ] as any;

    const signals = strongSignals();
    const newPriceData = { price: priceValue } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue,
      newPriceData,
      signals,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(true);
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('skips a 0 (unknown) price and compares with the last real price', async () => {
    const priceValue = 351_000;
    const priceHistory = [
      historyEntry(0, 12, { internal_id: 42 }),
      historyEntry(100_000, 20, { internal_id: 20 }),
      historyEntry(100_000, 30),
      historyEntry(200_000, 40),
      historyEntry(100_000, 50),
    ] as any;
    const newPriceData = { price: priceValue, item_iid: 11 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue,
      newPriceData,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(true);
    expect(result.newPriceData.noInflation_id).toBe(20);
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('a 0 (unknown) price does not turn a drop into inflation', async () => {
    // real case (The Bringer Plushie): 50B, 4B, then 0, then 20M
    const priceHistory = [
      historyEntry(0, 35, { internal_id: 3 }),
      historyEntry(4_000_000_000, 480, { internal_id: 2 }),
      historyEntry(50_000_000_000, 720, { internal_id: 1 }),
    ] as any;
    const newPriceData = { price: 20_000_000, item_iid: 13 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue: 20_000_000,
      newPriceData,
    });

    expect(result.msg).toBe(null);
    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBeUndefined();
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('clears an inflation flag that points to a 0 (unknown) price', async () => {
    const priceHistory = [
      historyEntry(20_000_000, 5, { internal_id: 4, noInflation_id: 3 }),
      historyEntry(0, 35, { internal_id: 3 }),
      historyEntry(4_000_000_000, 480, { internal_id: 2 }),
      historyEntry(50_000_000_000, 720, { internal_id: 1 }),
    ] as any;
    const newPriceData = { price: 21_000_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue: 21_000_000,
      newPriceData,
    });

    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBe(null);
  });

  test('auto-approves inflation when previous price is outdated', async () => {
    // Same threshold as ItemCardBadge / itemV2Price (6 months)
    const outdatedDays = PRICING.OUTDATED_AFTER_MONTHS * 31;
    const priceHistory = [
      historyEntry(260_000, outdatedDays, { internal_id: 42 }),
      historyEntry(100_000, outdatedDays + 8),
      historyEntry(100_000, outdatedDays + 18),
      historyEntry(200_000, outdatedDays + 28),
      historyEntry(100_000, outdatedDays + 38),
    ] as any;
    const newPriceData = { price: 351_000, item_iid: 12 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue: 351_000,
      newPriceData,
    });

    expect(result.msg).toBe('inflation');
    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBe(42);
    expect(LogService.createLog).toHaveBeenCalledWith(
      'inflationAutoApprove',
      expect.objectContaining({
        newPrice: 351_000,
        oldPrice: 260_000,
        reason: 'outdatedPrice',
      }),
      '12'
    );
  });

  test('never flags inflation when every previous price is 0 (unknown)', async () => {
    const priceValue = 300_000;
    const priceHistory = [
      historyEntry(0, 12, { internal_id: 42 }),
      historyEntry(0, 20),
      historyEntry(0, 30),
    ] as any;
    const newPriceData = { price: priceValue, item_iid: 13 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue,
      newPriceData,
    });

    expect(result.msg).toBe(null);
    expect(result.isManualCheck).toBe(false);
    expect(result.newPriceData.noInflation_id).toBeUndefined();
    expect(LogService.createLog).not.toHaveBeenCalled();
  });

  test('never auto-approves zero/outdated under forceMode', async () => {
    const outdatedDays = PRICING.OUTDATED_AFTER_MONTHS * 31;
    const priceHistory = [
      historyEntry(0, outdatedDays, { internal_id: 42 }),
      historyEntry(100_000, outdatedDays + 8),
      historyEntry(100_000, outdatedDays + 18),
      historyEntry(200_000, outdatedDays + 28),
      historyEntry(100_000, outdatedDays + 38),
    ] as any;
    const newPriceData = { price: 351_000 } as any;

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue: 351_000,
      newPriceData,
      forceMode: true,
    });

    expect(result.isManualCheck).toBe(true);
    expect(LogService.createLog).not.toHaveBeenCalled();
  });
});
