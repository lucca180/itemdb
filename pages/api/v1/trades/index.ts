import { NextApiRequest, NextApiResponse } from 'next';
import pMap from 'p-map';
import prisma from '../../../../utils/prisma';
import { ItemData, TradeData } from '../../../../types';
import { getClientIp } from '@utils/api/clientIp';
import { CheckAuth } from '../../../../utils/googleCloud';

import { Prisma } from '@prisma/generated/client';
import { shouldSkipTrade } from '../../../../utils/utils';
import hash from 'object-hash';
import { chunk } from 'lodash';
import { autoPriceTrades2 } from './autoPrice2';
import { newCreatePriceProcessFlow } from '../prices';
import { TradeItems, Trades } from '@prisma/generated/client';
import { getManyItems } from '../items/many';
import { isValidOptionalOwnerHash, omitOwnerHash, withoutOwnerData } from '@utils/ownerHash';
import { validateExtractorHash } from '@utils/api/hashValidator';
import { getImageId } from '@utils/item/imageId';
import { getJunkCutoff, hasJunkPrice } from '@utils/trades/junkTrade';
import { getDueTrades, holdTrade, releaseTrade } from '@utils/trades/waitingTrades';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

/** Caps parallel trade+items creates per ingest request (pool is 20/worker in prod). */
const TRADE_CREATE_CONCURRENCY = 4;

/** Caps parallel per-item price transactions inside processTradePrice. */
const TRADE_PRICE_ITEM_CONCURRENCY = 4;

type PendingTrade = Prisma.TradesCreateInput & {
  items: { create: Prisma.TradeItemsUncheckedCreateWithoutTradeInput[] };
};

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method === 'GET') return GET(req, res);
    if (req.method === 'POST') return POST(req, res);
    if (req.method === 'PATCH') return PATCH(req, res);

    if (req.method == 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH');
      return res.status(200).json({});
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const item_iid = req.query.item_iid as string | undefined;

  if (!item_iid) return res.status(400).json({ error: 'Missing item_iid' });

  const trades = await getItemTrades({ item_iid: Number(item_iid) });
  return res.json(trades);
};

const POST = async (req: NextApiRequest, res: NextApiResponse) => {
  const data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const payload = data.payload ?? data;
  const tarnumkey = req.headers['tarnumkey'] as string | undefined;

  const tradeLots = payload.tradeLots;
  const lang = payload.lang;

  if (
    !Array.isArray(tradeLots) ||
    tradeLots.some((lot) => !isValidOptionalOwnerHash(lot.ownerHash))
  )
    return res.status(400).json({ error: 'Invalid ownerHash' });

  const validationPayload = data.payload ?? { tradeLots: withoutOwnerData(tradeLots) };
  const hashValidation = await validateExtractorHash({
    req,
    endpoint: 'trades',
    hash: data.hash,
    payload: validationPayload,
    bypassKey: tarnumkey,
  });

  if (!hashValidation.valid) return res.status(400).json({ error: 'Invalid hash' });

  if (lang !== 'en') return res.status(400).json('Language must be english');

  const pendingCreates: PendingTrade[] = [];
  // trades of earlier requests, maybe from other users: they must not show up in the response
  const retriedTrades = new Set<PendingTrade>();
  // every item of a recognized lot, repeated lots included: last seen = still listed on the TP
  const seenItemIids = new Set<number>();
  let itemDataRaw: { [key: string]: ItemData } = {};

  const ip = getClientIp(req);
  const lotsToProcess = [
    ...tradeLots.map((lot) => ({ lot, ip, isRetry: false })),
    ...getDueTrades().map((trade) => ({ ...trade, isRetry: true })),
  ];

  for (const { lot, ip: senderIp, isRetry } of lotsToProcess) {
    const itemList: {
      name: string;
      image: string;
      image_id: string;
      order: number;
      item_iid: number | null;
      amount: number;
      price?: number;
    }[] = [];

    let fetchList: [string, string][] = [];

    for (const item of lot.items) {
      let { name, img, order, amount } = item;
      let imageId;

      if (!name || !img) continue;

      if (img) img = (img as string).replace(/^[^\/\/\s]*\/\//gim, 'https://');

      if (img) imageId = getImageId(img as string) ?? null;

      if (!imageId) continue;

      const itemKey = `${encodeURI(name.toLowerCase())}_${imageId}`;
      const itemData = itemDataRaw[itemKey];

      if (!itemData) {
        fetchList.push([name, imageId]);
      }

      const x = {
        name: name,
        image: img,
        image_id: imageId as string,
        item_iid: itemData ? itemData.internal_id : null,
        order: order,
        amount: amount || 1,
      };

      itemList.push(x);
    }

    if (itemList.length === 0) continue;

    const itemReq = await getManyItems({
      name_image_id: fetchList,
    });

    fetchList = [];

    itemDataRaw = { ...itemDataRaw, ...itemReq };

    let isMissingInfo = false;

    itemList.forEach((item) => {
      if (!item.item_iid) {
        const itemData = itemReq[`${encodeURI(item.name.toLowerCase())}_${item.image_id}`];
        if (itemData) {
          item.item_iid = itemData.internal_id;
        } else {
          item.item_iid = null;
          isMissingInfo = true;
        }
      }
    });

    // if we are missing item info, try again later: the item is probably in the queue
    if (isMissingInfo) {
      holdTrade(lot, senderIp);
      continue;
    }

    releaseTrade(lot.tradeID);

    itemList.forEach((item) => seenItemIids.add(item.item_iid!));

    const oldTradeHash = hash({
      wishlist: lot.wishList,
      items: itemList,
    });

    const newTradeHash = hash({
      wishlist: lot.wishList.toLowerCase().trim().replace(/\s/g, ''),
      items: itemList,
    });

    const similarTrades = await prisma.trades.findFirst({
      where: {
        owner: lot.owner,
        OR: [{ hash: newTradeHash }, { hash: oldTradeHash }],
        addedAt: {
          gte: new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 3),
        },
      },
    });

    if (similarTrades) continue;

    const isAllItemsEqual = itemList.every(
      (item) => item.name === itemList[0].name && item.image_id === itemList[0].image_id
    );

    const itemCount = itemList.reduce((acc, item) => acc + (item.amount || 1), 0);

    let isPriced = false;

    if (isAllItemsEqual && lot.instantBuy) {
      const uniquePrice = Math.floor(lot.instantBuy / itemCount);
      itemList.forEach((item) => {
        item['price'] = uniquePrice;
      });
      isPriced = true;
    }

    const createItems: Prisma.TradeItemsUncheckedCreateWithoutTradeInput[] = itemList.map(
      (item) => ({
        item_iid: item.item_iid,
        order: item.order,
        amount: item.amount || 1,
        price: item.price || null,
      })
    );

    const tradeData: PendingTrade = {
      trade_id: Number(lot.tradeID),
      wishlist: lot.wishList.trim(),
      owner: lot.owner,
      ownerHash: lot.ownerHash,
      ip_address: senderIp,
      priced:
        isPriced || (!lot.instantBuy && (lot.wishList === 'none' || shouldSkipTrade(lot.wishList))),
      processed:
        isPriced || (!lot.instantBuy && (lot.wishList === 'none' || shouldSkipTrade(lot.wishList))),
      isAllItemsEqual: isAllItemsEqual,
      itemsCount: itemCount,
      hash: newTradeHash,
      instantBuy: lot.instantBuy || null,
      createdAt: lot.createdAt ? new Date(lot.createdAt) : null,
      items: {
        create: createItems,
      },
    };

    // its not possible to use createMany with multiple related records
    // so we have to try to create the trade and then create the items
    pendingCreates.push(tradeData);
    if (isRetry) retriedTrades.add(tradeData);
  }

  const tradesToCreate = await withoutJunkTrades(pendingCreates, Object.values(itemDataRaw));

  // Per-trade failures (e.g. duplicate trade_id) must not abort the whole batch.
  const result = await pMap(
    tradesToCreate,
    async (tradeData) => {
      try {
        const value = await prisma.trades.create({
          data: tradeData,
          include: {
            items: true,
          },
        });
        return { status: 'fulfilled' as const, value };
      } catch (reason) {
        return { status: 'rejected' as const, reason };
      }
    },
    { concurrency: TRADE_CREATE_CONCURRENCY }
  );

  const tradesFulfilled = result
    .filter((x) => x.status === 'fulfilled')
    .map((x: any) => x.value) as unknown as (Trades & {
    items: TradeItems[];
  })[];

  await updateLastSeenTrades([...seenItemIids]);
  await newCreatePriceProcessFlow(tradesFulfilled.flatMap(tradeItemToProcessItem), true);
  await autoPriceTrades2(tradesFulfilled.filter((x) => !x.processed));

  const publicResult = result
    .filter((_, i) => !retriedTrades.has(tradesToCreate[i]))
    .map((entry) => {
      if (entry.status === 'rejected') return entry;

      return { status: entry.status, value: omitOwnerHash(entry.value) };
    });

  res.json(publicResult);
};

/**
 * Drops the trades made only of cheap items that are easy to buy: shops already cover their
 * prices. One item that isn't junk keeps the whole trade.
 */
const withoutJunkTrades = async (trades: PendingTrade[], items: ItemData[]) => {
  const cutoff = getJunkCutoff();
  const cheapIids = new Set(
    items.filter((item) => hasJunkPrice(item, cutoff)).map((item) => item.internal_id)
  );

  const isOnly = (trade: PendingTrade, iids: Set<number>) =>
    trade.items.create.every((item) => !!item.item_iid && iids.has(item.item_iid));

  const candidates = trades.filter((trade) => isOnly(trade, cheapIids));
  if (candidates.length === 0) return trades;

  // the 'sw' type covers the Shop Wizard, the SSW and user shops
  const seenForSale = await prisma.lastSeen.findMany({
    where: {
      type: 'sw',
      item_iid: {
        in: [...new Set(candidates.flatMap((x) => x.items.create.map((i) => i.item_iid!)))],
      },
      lastSeen: { gte: cutoff },
    },
    select: { item_iid: true },
  });

  const junkIids = new Set(seenForSale.map((x) => x.item_iid));
  const junkTrades = new Set(candidates.filter((trade) => isOnly(trade, junkIids)));

  return trades.filter((trade) => !junkTrades.has(trade));
};

const PATCH = async (req: NextApiRequest, res: NextApiResponse) => {
  const trade = req.body.trade as TradeData;
  const { user } = await CheckAuth(req);

  if (!user) return res.status(401).json({ error: 'Unauthorized' });

  if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' });

  await processTradePrice(trade, getClientIp(req));

  return res.status(200).json({ success: true, message: false });
};

const MAX_SUPPORTED_NUMBER = 99999999999;

export const processTradePrice = async (
  trade: TradeData | (Trades & { items: TradeItems[] }),
  /** ip of whoever caused the pricing (stored on the price process rows) */
  ip?: string | null
) => {
  let tradeHash = trade.hash;

  const originalTrade = await prisma.trades.findFirst({
    where: {
      trade_id: trade.trade_id,
    },
    include: {
      items: true,
    },
  });

  if (!tradeHash && originalTrade) tradeHash = originalTrade.hash;
  if (!tradeHash) throw 'processTradePrice: Missing tradeHash';

  const isUpdate = !!originalTrade?.processed;

  // this is the worst (or is it?)
  // update: (its getting worse and worse)
  // update 2: god help us all
  const itemTransactions = trade.items
    .filter((x) => x.price && Number(x.price) > 0 && Number(x.price) < MAX_SUPPORTED_NUMBER)
    .map((item) => {
      if (
        isUpdate &&
        originalTrade.items.find((x) => x.internal_id === item.internal_id)?.price === item.price
      )
        return [];

      // updateMany: the row may be gone (deleted item cascades its TradeItems) and update would throw P2025
      const transaction: any = [
        prisma.tradeItems.updateMany({
          where: {
            internal_id: item.internal_id,
            trade_id: trade.trade_id,
          },
          data: {
            price: item.price,
          },
        }),

        prisma.$executeRaw(Prisma.sql`
          UPDATE TradeItems ti
          JOIN Trades t0
            ON ti.trade_id = t0.trade_id
          AND t0.hash = ${tradeHash}
          AND t0.processed = 0
          AND t0.priced = 0
          SET ti.price = ${item.price}
          WHERE ti.order = ${item.order}
        `),
      ];

      if (isUpdate && originalTrade.tradesUpdated) {
        transaction.push(
          prisma.$executeRaw(Prisma.sql`
          UPDATE TradeItems ti
          JOIN Trades t ON ti.trade_id = t.trade_id
          SET ti.price = ${item.price}
          WHERE ti.order = ${item.order}
            AND t.trade_id IN (${Prisma.join(
              originalTrade.tradesUpdated.split(',').map((x) => Number(x))
            )})
        `)
        );
      }

      return prisma.$transaction(transaction, { isolationLevel: 'ReadUncommitted' });
    })
    .flat();

  await pMap(itemTransactions, (transaction) => transaction, {
    concurrency: TRADE_PRICE_ITEM_CONCURRENCY,
  });

  const itemUpdate = await getTradeItems(trade.trade_id, tradeHash);

  const tradesIDs = [...new Set(itemUpdate.map((x) => x.trade_id))];

  const tradeUpdate = prisma.trades.updateMany({
    where: {
      OR: [
        {
          trade_id: trade.trade_id,
        },
        tradeHash
          ? {
              hash: tradeHash,
              priced: false,
              processed: false,
            }
          : {},
      ],
    },
    data: {
      priced: true,
      tradesUpdated: tradesIDs.toString(),
      processed: true,
    },
  });

  // PriceProcess2 @@unique([type, neo_id]). Trades now use neo_id = TradeItems.internal_id
  // so each priced item gets its own queue row. Older rows used neo_id = trade_id;
  // delete both so re-price does not leave a collapsed leftover.
  if (isUpdate) {
    const relatedTradeIds = [
      ...new Set(
        [
          trade.trade_id,
          ...(originalTrade.tradesUpdated?.split(',').map((x) => Number(x)) ?? []),
          ...itemUpdate.map((x) => x.trade_id),
        ].filter((id) => Number.isFinite(id) && id > 0)
      ),
    ];

    const relatedItems = relatedTradeIds.length
      ? await prisma.tradeItems.findMany({
          where: { trade_id: { in: relatedTradeIds } },
          select: { internal_id: true, item_iid: true },
        })
      : [];

    const itemInternalIds = [...new Set(relatedItems.map((x) => x.internal_id))];
    const itemIids = [
      ...new Set(relatedItems.map((x) => x.item_iid).filter((iid): iid is number => !!iid)),
    ];
    const pp2Or = [
      ...(itemInternalIds.length ? [{ neo_id: { in: itemInternalIds } }] : []),
      ...(relatedTradeIds.length && itemIids.length
        ? [{ neo_id: { in: relatedTradeIds }, item_iid: { in: itemIids } }]
        : []),
    ];

    if (pp2Or.length) {
      await prisma.priceProcess2.deleteMany({
        where: {
          type: 'trade',
          OR: pp2Or,
        },
      });
    }
  }

  const addPriceProcess: Prisma.PriceProcess2UncheckedCreateInput[] = [];

  for (const item of itemUpdate.filter((x) => x.price)) {
    if (!item.item_iid) throw 'processTradePrice: Missing item_iid';
    if (!item.internal_id) throw 'processTradePrice: Missing internal_id';

    addPriceProcess.push({
      item_iid: item.item_iid,
      price: item.price!.toNumber(),
      // not trade_id: unique(type, neo_id) + skipDuplicates would keep only 1 item per lot
      neo_id: item.internal_id,
      stock: item.amount || 1,
      type: 'trade',
      owner: item.trade.owner,
      ownerHash: item.trade.ownerHash,
      addedAt: item.trade.addedAt,
      ip_address: ip ?? undefined,
    });
  }

  const [result] = await Promise.all([
    prisma.$transaction([tradeUpdate]),
    newCreatePriceProcessFlow(addPriceProcess, true),
  ]);

  return result;
};

type getItemTradesArgs = {
  item_iid?: number;
};

export const getItemTrades = async (args: getItemTradesArgs) => {
  const { item_iid } = args;

  if (!item_iid) {
    throw new Error('getItemTrades: At least one argument (item_iid) must be provided');
  }

  const tradeRaw = await prisma.trades.findMany({
    where: {
      items: {
        some: {
          item_iid: item_iid,
        },
      },
    },
    include: {
      items: {
        include: {
          item: true,
        },
      },
    },
    orderBy: { trade_id: 'desc' },
    take: 20,
  });

  const trades: TradeData[] = tradeRaw.map((t) => {
    return {
      trade_id: t.trade_id,
      owner: t.owner,
      wishlist: t.wishlist,
      addedAt: t.addedAt.toJSON(),
      processed: t.processed,
      priced: t.priced,
      hash: t.hash,
      instantBuy: t.instantBuy || null,
      createdAt: t.createdAt ? t.createdAt.toJSON() : null,
      items: t.items.map((i) => {
        return {
          name: i.item?.name || '',
          image: i.item?.image || '',
          image_id: i.item?.image_id || '',
          internal_id: i.internal_id,
          trade_id: i.trade_id,
          item_iid: i.item_iid || null,
          price: i.price?.toNumber() || null,
          order: i.order,
          addedAt: i.addedAt.toJSON(),
          amount: i.amount || 1,
        };
      }),
    };
  });

  return trades;
};

const LAST_SEEN_BATCH_SIZE = 500;

const updateLastSeenTrades = async (itemIids: number[]) => {
  if (itemIids.length === 0) return;

  const now = new Date();
  // sorted so concurrent requests lock the (item_iid, type) rows in the same order
  const sorted = [...new Set(itemIids)].sort((a, b) => a - b);

  for (const batch of chunk(sorted, LAST_SEEN_BATCH_SIZE)) {
    await prisma.$executeRaw`
      INSERT INTO lastSeen (item_iid, type, lastSeen)
      VALUES ${Prisma.join(batch.map((iid) => Prisma.sql`(${iid}, 'trade', ${now})`))}
      ON DUPLICATE KEY UPDATE lastSeen = GREATEST(lastSeen, VALUES(lastSeen))
    `;
  }
};

const getTradeItems = async (trade_id: number, hash: string | null) => {
  const res = (await prisma.$queryRaw`
    select * from tradeitems ti left join trades t on ti.trade_id = t.trade_id 
    where (t.hash = ${
      hash ?? '-1'
    } and t.processed = 0 and t.priced = 0) or t.trade_id = ${trade_id}
  `) as (TradeItems & Trades)[];

  return res.map((x) => ({
    internal_id: x.internal_id,
    trade_id: x.trade_id,
    order: x.order,
    price: x.price,
    amount: x.amount,
    addedAt: x.addedAt,
    item_iid: x.item_iid,
    trade: {
      trade_id: x.trade_id,
      owner: x.owner,
      ownerHash: x.ownerHash,
      wishlist: x.wishlist,
      addedAt: x.addedAt,
      processed: x.processed,
      priced: x.priced,
      hash: x.hash,
      tradesUpdated: x.tradesUpdated,
    },
  }));
};

const tradeItemToProcessItem = (
  trade: Trades & { items: TradeItems[] }
): Prisma.PriceProcess2CreateManyInput[] => {
  return trade.items
    .filter((x) => !!x.price && x.item_iid && x.internal_id)
    .map((item) => ({
      item_iid: item.item_iid!,
      price: item.price!.toNumber(),
      // not trade_id: unique(type, neo_id) + skipDuplicates would keep only 1 item per lot
      neo_id: item.internal_id,
      stock: item.amount || 1,
      type: 'trade',
      addedAt: item.addedAt,
      owner: trade.owner,
      ownerHash: trade.ownerHash,
      ip_address: trade.ip_address,
    }));
};
