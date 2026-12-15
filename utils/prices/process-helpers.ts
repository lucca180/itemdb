import { Prisma } from '@prisma/generated/client';
import { Decimal } from '@prisma/client/runtime/client';
import { coefficientOfVariation } from '@utils/utils';
import { differenceInCalendarDays, differenceInMonths, endOfDay, startOfDay } from 'date-fns';
import { tz } from '@date-fns/tz';
import { mean, standardDeviation } from 'simple-statistics';
import prisma from '@utils/prisma';
import { LogService } from '@services/ActionLogService';
import type { PriceSignals, PriceSkipReason } from '@utils/prices/pricing3';

export type { PriceSkipReason };

const EVENT_MODE = process.env.EVENT_MODE === 'true';

export const PRICING = {
  MIN_INFLATION_DIFF: 90000,
  MIN_LAST_UPDATE: 3,
  MIN_Z_SCORE: 4,
  MAX_Z_DAYS: 180,
  AUTO_APPROVE_SOURCE_SCORE: 0.75,
  /** Absolute margin above the pricing window's ownerMin (effective mult decays as 1+k/ownerMin). */
  AUTO_APPROVE_OWNER_EXTRA: 4,
  AUTO_APPROVE_MAX_SHARE: 0.35,
  /** Same threshold as ItemCardBadge / itemV2Price: price older than 6 months is outdated. */
  OUTDATED_AFTER_MONTHS: 6,
} as const;

export const getAutoApproveOwnerNeed = (ownerMin: number) =>
  ownerMin + PRICING.AUTO_APPROVE_OWNER_EXTRA;

/** An item has at most one price per day, and a "day" is the one the site shows (Neopian time). */
const PRICE_DAY_TZ = tz('America/Los_Angeles');

/** First and last instant of the price day that contains `date`, as plain Dates for Prisma. */
export const getPriceDayRange = (date: Date) => ({
  gte: new Date(startOfDay(date, { in: PRICE_DAY_TZ }).getTime()),
  lte: new Date(endOfDay(date, { in: PRICE_DAY_TZ }).getTime()),
});

// for a given number, calculate z-score
export const zScore = (x: number, data: number[]) => {
  if (data.length < PRICING.MIN_Z_SCORE) return 0;

  const meanVal = mean(data);
  const stdVal = standardDeviation(data);
  if (stdVal === 0) return 0;

  return (x - meanVal) / stdVal;
};

export type PriceHistory = {
  addedAt: Date;
  price: Decimal;
  noInflation_id: number | null;
  internal_id: number;
  manual_check: string | null;
};

type ShouldUpdateProps = {
  latestDate: Date;
  priceHistory: PriceHistory[];
  priceValue: number;
  forceMode?: boolean;
};

/** A 0 price means "unknown", not a value: it never takes part in any price math. */
const isUnknownPrice = (entry: PriceHistory) => entry.price.toNumber() === 0;

/** Price history without the unknown (0) prices, newest first. */
const getKnownHistory = (history: PriceHistory[]) => history.filter((x) => !isUnknownPrice(x));

export type ShouldUpdateResult = { update: true } | { update: false; reason: PriceSkipReason };

const SKIP = (reason: PriceSkipReason): ShouldUpdateResult => ({ update: false, reason });
const UPDATE: ShouldUpdateResult = { update: true };

// decision logic is unchanged from before — only the false-branches now carry a reason
// instead of a bare boolean, so callers keep gating on the exact same conditions.
export const shouldUpdatePrice = (args: ShouldUpdateProps): ShouldUpdateResult => {
  const { latestDate, priceHistory, priceValue } = args;
  let { forceMode } = args;

  const oldPriceRaw = priceHistory[0];
  const oldPrice = oldPriceRaw.price.toNumber();
  const isPendingCheck = !!oldPriceRaw?.manual_check;
  const isInflation = !!oldPriceRaw.noInflation_id;

  const daysSinceLastUpdate = differenceInCalendarDays(latestDate, oldPriceRaw.addedAt, {
    in: PRICE_DAY_TZ,
  });

  // hard stop: never two prices on the same day, not even in force mode or over a pending check
  if (daysSinceLastUpdate === 0) return SKIP('same_day_update');

  // the current price is unknown (0): any real price replaces it
  if (isUnknownPrice(oldPriceRaw)) {
    return latestDate < oldPriceRaw.addedAt ? SKIP('stale_data') : UPDATE;
  }

  // get all price history except the current price and convert to number
  const prices = getPrices(priceHistory);

  // ---------- Z-SCORE VERSION ---------- //
  if (prices.length >= PRICING.MIN_Z_SCORE) {
    const zNew = zScore(priceValue, prices);
    const zNewAbs = Math.abs(zNew);

    const percentDiff = Math.abs(priceValue - oldPrice) / oldPrice;
    const absDiff = Math.abs(priceValue - oldPrice);

    const minUpdate = PRICING.MIN_LAST_UPDATE;

    forceMode = forceMode || isPendingCheck;

    if (latestDate < oldPriceRaw.addedAt) return SKIP('stale_data');
    if (!forceMode && daysSinceLastUpdate <= 1) return SKIP('same_day_update');

    if (!forceMode && daysSinceLastUpdate < minUpdate && zNewAbs < 2.5)
      return SKIP('awaiting_confirmation');

    const specialMode = EVENT_MODE || isInflation || forceMode;

    if (specialMode) return UPDATE;

    if (absDiff < 1000 && daysSinceLastUpdate <= minUpdate * 1.5)
      return SKIP('insignificant_change');

    // clear outlier: wait for more data before pricing
    if (zNew >= 3.2 && daysSinceLastUpdate <= minUpdate) return SKIP('awaiting_confirmation');

    // insignificant change: wait
    if (zNewAbs <= 2 && percentDiff < varThresholds(oldPrice) && daysSinceLastUpdate <= minUpdate)
      return SKIP('insignificant_change');

    return UPDATE;
  }

  // ---------- LEGACY VERSION ---------- //

  const variation = coefficientOfVariation([oldPrice, priceValue]);
  const priceDiff = Math.abs(oldPrice - priceValue);

  forceMode = forceMode || isPendingCheck;

  if (!forceMode && daysSinceLastUpdate <= 1) return SKIP('same_day_update');

  if (latestDate < oldPriceRaw.addedAt) {
    return SKIP('stale_data');
  }

  if (!forceMode && daysSinceLastUpdate < 3 && priceDiff < 100000)
    return SKIP('awaiting_confirmation');

  if (
    !forceMode &&
    daysSinceLastUpdate < PRICING.MIN_LAST_UPDATE &&
    variation < 30 &&
    priceDiff < 25000
  )
    return SKIP('awaiting_confirmation');

  /*
      ignore small variations
      don't ignore if event mode is active
      or if the price is inflated
      or if force mode is active
    */
  if (
    (variation <= 5 || priceDiff < 2500) &&
    daysSinceLastUpdate <= 15 &&
    !EVENT_MODE &&
    !isInflation &&
    !forceMode
  )
    return SKIP('insignificant_change');

  return UPDATE;
};

export type handleInflationArgs = {
  newPriceData: Prisma.ItemPricesUncheckedCreateInput;
  latestDate: Date;
  priceHistory: PriceHistory[];
  priceValue: number;
  signals?: PriceSignals;
  forceMode?: boolean;
};

type handleInflationReturn = {
  newPriceData: Prisma.ItemPricesUncheckedCreateInput;
  isManualCheck: boolean;
  msg: string | null;
};

export const canAutoApprove = (signals: PriceSignals | undefined, forceMode = false) => {
  if (!signals || forceMode || EVENT_MODE) return false;

  const ownerNeed = getAutoApproveOwnerNeed(signals.ownerMin);

  return (
    signals.sourceScore >= PRICING.AUTO_APPROVE_SOURCE_SCORE &&
    signals.owners >= ownerNeed &&
    signals.maxShare <= PRICING.AUTO_APPROVE_MAX_SHARE
  );
};

/** Auto-approve when the previous real price is outdated (unknown 0 prices are never compared). */
export const canAutoApproveFromOldPrice = (
  oldPriceRaw: PriceHistory,
  latestDate: Date,
  forceMode = false
): 'outdatedPrice' | false => {
  if (forceMode) return false;

  if (differenceInMonths(latestDate, oldPriceRaw.addedAt) >= PRICING.OUTDATED_AFTER_MONTHS) {
    return 'outdatedPrice';
  }

  return false;
};

/** Pure check: would this priceValue be flagged as a *new* inflation vs the last real price? */
export const isNewInflation = (priceHistory: PriceHistory[], priceValue: number) => {
  const knownHistory = getKnownHistory(priceHistory);
  if (!knownHistory.length) return false;

  const oldPriceRaw = knownHistory[0];
  if (oldPriceRaw.noInflation_id) return false;

  const prices = getPrices(knownHistory.slice(1));
  const oldPrice = oldPriceRaw.price.toNumber();
  const priceDiff = Math.abs(oldPrice - priceValue);
  const zNew = zScore(priceValue, prices);
  const percentDiff = priceDiff / oldPrice;
  const variation = coefficientOfVariation([oldPrice, priceValue]);
  const hasZScores = prices.length >= PRICING.MIN_Z_SCORE && standardDeviation(prices) > 0;

  if (hasZScores) {
    return (
      priceDiff >= PRICING.MIN_INFLATION_DIFF &&
      zNew >= 2.5 &&
      priceValue > oldPrice &&
      percentDiff >= 0.35
    );
  }

  if (priceDiff < PRICING.MIN_INFLATION_DIFF || oldPrice >= priceValue) return false;
  if (variation >= 75) return true;
  if (priceValue >= 100000 && variation >= 50) return true;
  return false;
};

export const handleInflation = async (
  args: handleInflationArgs
): Promise<handleInflationReturn> => {
  const { latestDate, priceHistory, priceValue, newPriceData, signals, forceMode } = args;

  // unknown (0) prices are skipped: compare with the last real price
  const knownHistory = getKnownHistory(priceHistory);
  const oldPriceRaw = knownHistory[0];

  // no real price to compare with: nothing to flag
  if (!oldPriceRaw) {
    await handleAutoApproval({ ...args, newPriceData });
    return { newPriceData, isManualCheck: false, msg: null };
  }

  const prices = getPrices(knownHistory.slice(1));
  const oldPrice = oldPriceRaw.price.toNumber();

  const isInflation = !!oldPriceRaw.noInflation_id;

  const zNew = zScore(priceValue, prices);
  const variation = coefficientOfVariation([oldPrice, priceValue]);

  const hasZScores = prices.length >= PRICING.MIN_Z_SCORE && standardDeviation(prices) > 0;

  // ---------- Z-SCORE / LEGACY: new inflation ---------- //
  if (!isInflation && isNewInflation(priceHistory, priceValue)) {
    newPriceData.noInflation_id = oldPriceRaw.internal_id;

    const oldPriceReason = canAutoApproveFromOldPrice(oldPriceRaw, latestDate, forceMode);
    const signalsApprove = hasZScores && canAutoApprove(signals, forceMode);

    // Legacy path only auto-approves on unreliable old prices (0 / outdated)
    if (oldPriceReason || signalsApprove) {
      await LogService.createLog(
        'inflationAutoApprove',
        {
          newPrice: priceValue,
          oldPrice,
          ...(oldPriceReason ? { reason: oldPriceReason } : {}),
          ...(signalsApprove && signals ? signals : {}),
        },
        newPriceData.item_iid?.toString()
      );

      return {
        msg: 'inflation',
        isManualCheck: false,
        newPriceData,
      };
    }

    return {
      msg: 'inflation',
      isManualCheck: true,
      newPriceData,
    };
  }
  // ---------- END OF LEGACY VERSION ---------- //

  // update an inflated price
  if (isInflation) {
    const lastNormalPriceRaw = priceHistory.find(
      (x) => x.internal_id === oldPriceRaw.noInflation_id
    );

    if (!lastNormalPriceRaw)
      return {
        msg: 'inflation without normal price',
        isManualCheck: true,
        newPriceData,
      };

    const lastNormalPrice = lastNormalPriceRaw.price.toNumber();

    const daysWithInflation = differenceInCalendarDays(latestDate, lastNormalPriceRaw.addedAt);
    const normalZScore = zScore(lastNormalPrice, prices);
    const zDiffNormal = Math.abs(zNew - normalZScore);
    const percentDiff = Math.abs(priceValue - lastNormalPrice) / lastNormalPrice;

    const inflationDiff = priceValue - lastNormalPrice;

    newPriceData.noInflation_id = oldPriceRaw.noInflation_id;

    // flagged against an unknown (0) price: there is no normal price to compare with
    if (lastNormalPrice === 0) newPriceData.noInflation_id = null;

    const pricesWithInflation = priceHistory.filter(
      (x) =>
        x.addedAt > lastNormalPriceRaw.addedAt &&
        x.noInflation_id === lastNormalPriceRaw.internal_id
    );

    // --------- Z-SCORE VERSION ---------- //
    if (hasZScores) {
      const priceIsNearNormal = zDiffNormal < 2.5 && percentDiff < 0.2;

      if (
        inflationDiff <= PRICING.MIN_INFLATION_DIFF ||
        (daysWithInflation >= 60 && zNew < 2.5 && pricesWithInflation.length >= 3) ||
        priceIsNearNormal ||
        lastNormalPrice >= priceValue
      )
        newPriceData.noInflation_id = null;
    }

    // --------- LEGACY VERSION ---------- //
    if (!hasZScores) {
      const inflationVariation = coefficientOfVariation([lastNormalPrice, priceValue]);

      if (
        inflationDiff <= PRICING.MIN_INFLATION_DIFF ||
        (daysWithInflation >= 60 && variation < 30 && pricesWithInflation.length >= 3) ||
        inflationVariation < 50 ||
        lastNormalPrice >= priceValue
      )
        newPriceData.noInflation_id = null;
    }
    // ---------- END OF LEGACY VERSION ---------- //
  }

  await handleAutoApproval({ ...args, newPriceData });

  return { newPriceData, isManualCheck: false, msg: null };
};

export const handleAutoApproval = async (args: handleInflationArgs) => {
  const { priceHistory, newPriceData, latestDate } = args;

  const oldPriceRaw = priceHistory[0];
  const isPendingCheck = !!oldPriceRaw?.manual_check;

  const daysSinceLastUpdate = differenceInCalendarDays(latestDate, oldPriceRaw.addedAt);

  // auto-approve inflation prices if the new price is also inflated
  if (isPendingCheck && newPriceData.noInflation_id) {
    await prisma.itemPrices.update({
      where: { internal_id: oldPriceRaw.internal_id },
      data: { manual_check: null },
    });

    await LogService.createLog(
      'inflationAutoApprove',
      {
        newPrice: Number(newPriceData.price),
        oldPrice: oldPriceRaw.price.toNumber(),
      },
      newPriceData.item_iid?.toString()
    );
  }

  // delete inflation price if the new price is normal and was added recently
  if (isPendingCheck && daysSinceLastUpdate <= 5 && !newPriceData.noInflation_id) {
    await prisma.itemPrices.delete({
      where: { internal_id: oldPriceRaw.internal_id },
    });

    await LogService.createLog(
      'inflationDelete',
      {
        newPrice: Number(newPriceData.price),
        oldPrice: oldPriceRaw.price.toNumber(),
      },
      newPriceData.item_iid?.toString()
    );
  }
};

const getPrices = (fullHistory: PriceHistory[]) => {
  const history = getKnownHistory(fullHistory);

  let res = history.filter(
    (x) => x.addedAt >= new Date(Date.now() - PRICING.MAX_Z_DAYS * 24 * 60 * 60 * 1000)
  );
  if (res.length < PRICING.MIN_Z_SCORE) res = history;

  return res.map((x) => x.price.toNumber());
};

const varThresholds = (price: number) => {
  if (price < 1_000) return 1.75;
  if (price < 10_000) return 0.7;
  if (price < 50_000) return 0.45;

  return 0.4;
};
