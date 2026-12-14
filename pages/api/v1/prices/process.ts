import type { NextApiRequest, NextApiResponse } from 'next';
import prisma from '../../../../utils/prisma';
import { ItemPrices, PriceProcess2, Prisma } from '@prisma/generated/client';
import { differenceInCalendarDays } from 'date-fns';
import { processPrices3, type PriceSignals, type PriceSkipReason } from '@utils/prices/pricing3';
import {
  handleInflation,
  PRICING,
  shouldUpdatePrice,
  type PriceHistory,
} from '@utils/prices/process-helpers';
import { countReasons, getPriceHistories, parseProcessIds } from '@utils/prices/process-batch';
import pMap from 'p-map';
import { HomeRevalidateTags, ItemRevalidateTags } from '@utils/appCacheTags';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';

export const MAX_DAYS = 30;
export const MAX_PAST_DAYS = 60;

// Caps parallel updateOrAddDB calls per POST so a single processing run
// cannot exhaust the MariaDB pool (connectionLimit is per PM2 worker).
const PRICE_PROCESS_DB_CONCURRENCY = 5;

const TARNUM_KEY = process.env.TARNUM_KEY;

const MIN_LAST_UPDATE = PRICING.MIN_LAST_UPDATE;

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET');
    return res.status(200).json({});
  }

  if (
    process.env.NODE_ENV !== 'development' &&
    (!req.headers.authorization || req.headers.authorization !== TARNUM_KEY)
  )
    return res.status(401).json({ error: 'Unauthorized' });

  if (req.method === 'GET') return GET(req, res);
  if (req.method === 'POST') return POST(req, res);
  if (req.method === 'DELETE') return DELETE(req, res);

  return res.status(405).json({ error: 'Method not allowed' });
}

/** Popular items need this many unprocessed rows in the last MIN_LAST_UPDATE days. */
const POPULAR_MIN_ROWS = 20;

type QueueRow = { item_iid: number; count: bigint | number };

/**
 * Items waiting for a price check. The normal queue holds items without a recent price; the
 * popular one, items with a recent price that got many new rows since. No ORDER BY: every run
 * walks the whole queue, and PriceProcessHistory is what moves it forward.
 */
const getQueueItems = async (
  checkPopular: boolean,
  page?: { limit: number; offset: number }
): Promise<{ item_iid: number; count: number }[]> => {
  const maxDate = new Date(Date.now() - MAX_DAYS * 24 * 60 * 60 * 1000);
  const maxDateFormated = maxDate.toISOString().split('T')[0];

  const maxPast = new Date(Date.now() - MAX_PAST_DAYS * 24 * 60 * 60 * 1000);
  const maxPastFormated = maxPast.toISOString().split('T')[0];

  const lastDays = new Date(Date.now() - MIN_LAST_UPDATE * 24 * 60 * 60 * 1000);
  const lastDaysFormated = lastDays.toISOString().split('T')[0];

  const limitSql = page ? Prisma.sql`LIMIT ${page.limit} OFFSET ${page.offset}` : Prisma.empty;

  // Group first, then check ItemPrices/PriceProcessHistory once per item instead of once per row.
  const rows = checkPopular
    ? await prisma.$queryRaw<QueueRow[]>`
      SELECT g.item_iid, g.count FROM (
        SELECT item_iid, COUNT(*) as count FROM PriceProcess2
        WHERE
          addedAt >= ${lastDaysFormated} AND
          processed = 0
        GROUP BY item_iid
        HAVING count >= ${POPULAR_MIN_ROWS}
      ) g
      WHERE
        EXISTS (
          SELECT 1 FROM ItemPrices a WHERE
          a.addedAt >= ${lastDaysFormated}
          and a.item_iid = g.item_iid
        ) AND
        NOT EXISTS (
          SELECT 1 FROM PriceProcessHistory b WHERE
          b.item_iid = g.item_iid
        )
      ${limitSql}
    `
    : await prisma.$queryRaw<QueueRow[]>`
      SELECT g.item_iid, g.count FROM (
        SELECT item_iid, COUNT(*) as count, MAX(addedAt) as MAX_addedAt FROM PriceProcess2
        WHERE
          addedAt >= ${maxPastFormated} AND
          processed = 0
        GROUP BY item_iid
        HAVING count >= 10 OR (MAX_addedAt <= ${maxDateFormated} and count >= 3)
      ) g
      WHERE
        NOT EXISTS (
          SELECT 1 FROM ItemPrices a WHERE
          a.addedAt >= ${lastDaysFormated}
          and a.item_iid = g.item_iid
        ) AND
        NOT EXISTS (
          SELECT 1 FROM PriceProcessHistory b WHERE
          b.item_iid = g.item_iid
        )
      ${limitSql}
    `;

  return rows.map((x) => ({ item_iid: Number(x.item_iid), count: Number(x.count) }));
};

const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  // list=true: both queues as item ids, computed once per run; the caller then POSTs them in chunks
  if (req.query.list === 'true') {
    const normal = await getQueueItems(false);
    const popular = await getQueueItems(true);

    return res.status(200).json({
      normal: normal.map((x) => x.item_iid),
      popular: popular.map((x) => x.item_iid),
      totalQueue: normal.length + popular.length,
    });
  }

  const queue = await getQueueItems(req.query.checkPopular === 'true');

  return res.status(200).json({ totalQueue: queue.length });
};

const POST = async (req: NextApiRequest, res: NextApiResponse) => {
  const maxPast = new Date(Date.now() - MAX_PAST_DAYS * 24 * 60 * 60 * 1000);

  const parsedIds = parseProcessIds(req.body.ids);
  if (parsedIds === 'invalid') return res.status(400).json({ error: 'Invalid ids' });

  let ids: number[] = [];

  if (parsedIds) {
    // ids come from GET ?list=true; skip items already checked since (e.g. a retried call)
    const checked = await prisma.priceProcessHistory.findMany({
      where: { item_iid: { in: parsedIds } },
      select: { item_iid: true },
    });
    const checkedIds = new Set(checked.map((x) => x.item_iid));
    ids = parsedIds.filter((id) => !checkedIds.has(id));
  } else {
    let limit = Number(req.body.limit);
    limit = isNaN(limit) ? 10000 : limit;

    let groupByLimit = Number(req.body.groupByLimit);
    groupByLimit = isNaN(groupByLimit) ? 1000 : groupByLimit;

    let page = Number(req.body.page);
    page = isNaN(page) ? 0 : page;

    const queue = await getQueueItems(req.body.checkPopular === 'true', {
      limit: groupByLimit,
      offset: page * groupByLimit,
    });

    let total = 0;

    for (const rawItem of queue) {
      if (total >= limit) break;

      ids.push(rawItem.item_iid);
      total += rawItem.count;
    }
  }

  if (!ids.length) {
    return res.send({
      priceUpdate: { count: 0 },
      priceProcessed: { count: 0 },
      manualCheck: [],
      reasons: {},
    });
  }

  const processList = await prisma.priceProcess2.findMany({
    where: {
      processed: false,
      item_iid: { in: ids },
      addedAt: { gte: maxPast },
    },
  });

  const { priceUpdate, priceProcessed, manualCheck, updatedIDs, reasons } = await doProcessPrices(
    processList,
    ids
  );

  // Both calls run in parallel; triggerAppRevalidation never throws and skips empty tag lists.
  const pricedIDs = updatedIDs.filter((id) => id > 0);
  await Promise.all([
    // One call per run: expire the item record and price history of every item with a new price,
    // so item pages show it on the next request (admin flows revalidate their own item).
    triggerAppRevalidation({
      tags: pricedIDs.flatMap((id) => [...ItemRevalidateTags.prices(id)]),
      immediate: true,
    }),
    // The home's latest prices refresh in the background (not critical enough to block the home)
    triggerAppRevalidation({
      tags: pricedIDs.length > 0 ? [HomeRevalidateTags.latestPrices] : [],
    }),
  ]);

  return res.send({
    priceUpdate,
    priceProcessed,
    manualCheck,
    reasons: countReasons(reasons),
  });
};

const DELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  // Resets the processing history so items can re-enter the queue. Stale PriceProcess2 rows are
  // removed by scripts/cleanup-price-process.ts (cron), not here.
  const history = await prisma.priceProcessHistory.deleteMany({});

  return res.status(200).json({ priceProcessHistory: history.count });
};

export const doProcessPrices = async (
  processList: PriceProcess2[],
  ids: number[],
  forceMode = false
) => {
  const processedIDs: number[] = [];
  // per-item reason the algorithm produced no price row: the admin force-run path reads the
  // item's reason, the bulk/cron POST returns counts per reason.
  const reasons: Record<number, PriceSkipReason | 'error'> = {};

  // 1) compute a price for every item (pure, no DB)
  const computed: {
    itemId: number;
    allItemData: PriceProcess2[];
    newPrice: Extract<ReturnType<typeof processPrices3>, { price: number }>;
  }[] = [];

  for (const itemId of ids) {
    const allItemData = processList.filter((x) => x.item_iid === itemId);

    let newPrice: ReturnType<typeof processPrices3>;
    try {
      newPrice = processPrices3(allItemData, forceMode);
    } catch (e) {
      console.error(e, allItemData[0]);
      if (e === 'NaN price') {
        reasons[itemId] = 'error';
        continue;
      }
      throw e;
    }

    if ('reason' in newPrice) {
      reasons[itemId] = newPrice.reason;
      continue;
    }

    computed.push({ itemId, allItemData, newPrice });
  }

  // 2) price history of the items that got a price, in one query
  const histories = await getPriceHistories(computed.map((x) => x.itemId));

  // 3) decide and build the new price rows
  const priceAddResults = await pMap(
    computed,
    async ({ itemId, allItemData, newPrice }) => {
      const item = allItemData[0];

      const allIDs = allItemData
        .filter((x) => x.addedAt <= newPrice.latestDate)
        .map((x) => x.internal_id);

      try {
        const result = await updateOrAddDB(
          item,
          newPrice.price,
          allItemData.map((x) => x.internal_id),
          newPrice.latestDate,
          histories.get(itemId) ?? [],
          forceMode,
          newPrice.signals
        );

        if ('reason' in result) {
          reasons[itemId] = result.reason;
          return undefined;
        }

        processedIDs.push(...allIDs);
        return result.data;
      } catch (e) {
        // mirror the previous Promise.allSettled behavior: skip failed DB writes
        console.error(e, item);
        reasons[itemId] = 'error';
        return undefined;
      }
    },
    { concurrency: PRICE_PROCESS_DB_CONCURRENCY }
  );

  const priceAddList = priceAddResults.filter((x) => !!x) as ItemPrices[];

  const updatedIDs = priceAddList
    .filter((x) => !!x && !x.manual_check)
    .map((x) => x.item_iid ?? -1);

  const result = await prisma.$transaction([
    prisma.itemPrices.updateMany({
      where: {
        item_iid: { in: updatedIDs },
        isLatest: true,
      },
      data: {
        isLatest: null,
      },
    }),
    prisma.itemPrices.createMany({ data: priceAddList, skipDuplicates: true }),
  ]);

  await prisma.priceProcess2.updateMany({
    data: { processed: true },
    where: {
      internal_id: { in: processedIDs },
    },
  });

  const manualCheckList = priceAddList.filter((x) => x.manual_check).map((x) => x.item_iid);

  await prisma.priceProcessHistory.createMany({
    data: ids.map((x) => ({
      item_iid: x,
    })),

    skipDuplicates: true,
  });

  return {
    priceUpdate: result[0],
    priceProcessed: result[1],
    manualCheck: manualCheckList,
    priceAddList,
    /** Items that got a new current price (manual-check prices excluded). */
    updatedIDs,
    reasons,
  };
};

type UpdateOrAddResult =
  { data: Prisma.ItemPricesUncheckedCreateInput } | { reason: PriceSkipReason };

async function updateOrAddDB(
  priceData: PriceProcess2,
  priceValue: number,
  usedIDs: number[],
  latestDate: Date,
  /** Latest prices of the item, newest first (getPriceHistories). */
  priceHistory: PriceHistory[],
  forceMode = false,
  signals?: PriceSignals
): Promise<UpdateOrAddResult> {
  let newPriceData: Prisma.ItemPricesUncheckedCreateInput = {
    item_iid: priceData.item_iid,
    price: priceValue,
    manual_check: null,
    isLatest: true,
    addedAt: latestDate,
    usedProcessIDs: usedIDs.toString(),
  };

  try {
    if (!priceData.item_iid) throw 'invalid data';

    const oldPriceRaw = priceHistory[0] || null;

    if (!oldPriceRaw) {
      const item = await prisma.items.findFirst({ where: { internal_id: priceData.item_iid } });

      // do not add prices for new items
      if (differenceInCalendarDays(latestDate, item!.addedAt) < 2) return { reason: 'new_item' };

      return { data: newPriceData };
    }

    const decision = shouldUpdatePrice({ latestDate, priceHistory, priceValue, forceMode });
    if (!decision.update) return { reason: decision.reason };

    const result = await handleInflation({
      latestDate,
      priceHistory,
      priceValue,
      newPriceData,
      signals,
      forceMode,
    });

    newPriceData = result.newPriceData;

    if (result.isManualCheck) {
      throw result.msg;
    }

    return { data: newPriceData };
  } catch (e) {
    if (typeof e !== 'string') {
      console.error('PRICE PROCESS ERROR:', e);
      throw e;
    }

    // if (e === 'inflation') return newPriceData;

    return {
      data: {
        ...newPriceData,
        manual_check: e,
        isLatest: null,
      },
    };
  }
}
