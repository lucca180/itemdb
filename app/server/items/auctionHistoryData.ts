import 'server-only';

import type { ItemAuctionData } from '@types';
import prisma from '@utils/prisma';
import { Prisma } from '@prisma/generated/client';
import { getItem } from '@pages/api/v1/items/[id_name]';
import { medianSorted } from 'simple-statistics';
import { removeOutliersCombined } from '@utils/prices/pricing3';
import { collapseAuctionRelistings } from '@utils/item/auctionRelisting';
import { HISTORY_MAX_DAYS } from '@app/server/items/tradingHistoryData';

/**
 * Auction House history of an item (`RestockAuctionHistory` rows of type `auction`): the item
 * page's auction card (`getItemAuctionSummary`) and the seen-history modal / API (`getAuctionData`).
 */

/** Columns of `RestockAuctionHistory` the auction history uses (no IP, hash, stock or type). */
const AUCTION_SELECT = {
  internal_id: true,
  neo_id: true,
  item_iid: true,
  price: true,
  owner: true,
  ownerHash: true,
  otherInfo: true,
  addedAt: true,
} satisfies Prisma.RestockAuctionHistorySelect;

type AuctionRow = Prisma.RestockAuctionHistoryGetPayload<{ select: typeof AUCTION_SELECT }>;

/** Auctions in the median: the most recent listings (sold ones, on the item page). */
const AUCTION_MEDIAN_SAMPLE = 40;

function toAuctionData(p: AuctionRow): ItemAuctionData {
  const parts = p.otherInfo?.split(',') ?? [];
  const flagPart = parts[0]?.toLowerCase() ?? '';
  const flag = flagPart.includes('nf') ? 'NF' : flagPart.includes('gm') ? 'GM' : null;
  const bidRaw = parts[3];
  const bidParsed = bidRaw != null && bidRaw !== '' ? Number(bidRaw) : NaN;
  const bidCount = Number.isInteger(bidParsed) ? bidParsed : null;

  return {
    auction_id: p.neo_id,
    internal_id: p.internal_id,
    item_iid: p.item_iid,
    price: p.price,
    owner: p.owner ?? 'unknown',
    isNF: flag === 'NF',
    flag,
    hasBuyer: !p.otherInfo?.includes('nobody'),
    addedAt: p.addedAt.toJSON(),
    timeLeft: parts[1] ?? null,
    bidCount,
  };
}

/** Median of the listings' prices without outliers; null under 5 listings. */
function auctionPriceMedian(listings: { price: number }[]) {
  const prices = listings
    .slice(0, AUCTION_MEDIAN_SAMPLE)
    .map((p) => p.price)
    .sort((a, b) => a - b);

  // medianSorted averages the two middle values on even counts; prices are whole NP.
  return prices.length >= 5 ? Math.round(medianSorted(removeOutliersCombined(prices))) : null;
}

/**
 * What the item page's auction card shows: the newest `recentLimit` auctions, how many auctions
 * of the window sold, and the median price of the latest sold ones. Same numbers as
 * `getAuctionData(id).recent / .sold` and `getAuctionData(id, true).priceMedian`, from three
 * bounded queries instead of loading the window twice (~68k rows, ~25 MB for the busiest items).
 */
export const getItemAuctionSummary = async (internalId: number, recentLimit = 20) => {
  const where = {
    item_iid: internalId,
    type: 'auction',
    addedAt: { gte: new Date(Date.now() - 1000 * 60 * 60 * 24 * HISTORY_MAX_DAYS) },
  } satisfies Prisma.RestockAuctionHistoryWhereInput;

  const [recentRaw, totalSold, soldRaw] = await Promise.all([
    prisma.restockAuctionHistory.findMany({
      where,
      select: AUCTION_SELECT,
      orderBy: { addedAt: 'desc' },
      take: recentLimit,
    }),
    // counted like `getAuctionData`: no "nobody" in otherInfo (a missing otherInfo counts as sold)
    prisma.restockAuctionHistory.count({
      where: {
        ...where,
        OR: [{ otherInfo: null }, { NOT: { otherInfo: { contains: 'nobody' } } }],
      },
    }),
    // the sold listings of `getAuctionData(id, true)`: bought, and closed or ending in < 30 min.
    // All of them have a buyer, so no relisting chain collapses there.
    prisma.restockAuctionHistory.findMany({
      where: {
        ...where,
        otherInfo: { not: { contains: 'nobody' } },
        OR: [{ otherInfo: { contains: '< 30 min' } }, { otherInfo: { contains: 'closed' } }],
      },
      select: { price: true },
      orderBy: { addedAt: 'desc' },
      take: AUCTION_MEDIAN_SAMPLE,
    }),
  ]);

  return {
    recent: recentRaw.map(toAuctionData),
    totalSold,
    soldMedianPrice: auctionPriceMedian(soldRaw),
  };
};

export const getAuctionData = async (
  name: string | number,
  onlySold = false,
  collapseRelistings = false
) => {
  let auctionRaw = await prisma.restockAuctionHistory.findMany({
    select: AUCTION_SELECT,
    where: {
      item:
        typeof name === 'string'
          ? {
              name: name,
            }
          : undefined,
      item_iid: typeof name === 'number' ? name : undefined,
      otherInfo: onlySold
        ? {
            not: {
              contains: 'nobody',
            },
          }
        : {},
      addedAt: {
        gte: new Date(Date.now() - 1000 * 60 * 60 * 24 * HISTORY_MAX_DAYS),
      },
      type: 'auction',
    },
    orderBy: { addedAt: 'desc' },
  });

  // auction always has the same item
  const item = await getItem(auctionRaw[0]?.item_iid || 0);

  // only include < 30 min or closed auctions
  if (onlySold) {
    auctionRaw = auctionRaw.filter((p) => {
      const otherInfo = p.otherInfo?.toLowerCase() || '';
      return otherInfo.includes('< 30 min') || otherInfo.includes('closed');
    });
  }

  const uniqueOwners = new Set();
  let soldAuctions = 0;
  const totalAuctions = auctionRaw.length;

  const auctions: ItemAuctionData[] = auctionRaw.map((p) => {
    uniqueOwners.add(p.owner);
    if (!p.otherInfo?.includes('nobody')) soldAuctions++;
    return toAuctionData(p);
  });

  // ownerHash stays server-side: it is only used as the relisting identity key.
  const ownerHashes = new Map(auctionRaw.map((p) => [p.internal_id, p.ownerHash]));
  const listings = collapseAuctionRelistings(auctions, ownerHashes);

  // Each relisting chain counts once in the median, using its most recent price.
  const median = auctionPriceMedian(listings);

  return {
    recent: (collapseRelistings ? listings : auctions).slice(0, 40),
    item: item,
    total: totalAuctions,
    sold: soldAuctions,
    uniqueOwners: uniqueOwners.size,
    period: HISTORY_MAX_DAYS,
    priceMedian: median,
  };
};
