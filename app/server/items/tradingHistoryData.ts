import 'server-only';

import type { ItemRestockData, TradeData } from '@types';
import prisma from '@utils/prisma';
import { Prisma } from '@prisma/generated/client';
import { getItem } from '@pages/api/v1/items/[id_name]';
import { addTradeRelistingHistory, findTradeTargetItem } from '@utils/item/tradeRelisting';

/** Window of the seen histories (trades, restocks, auctions). */
export const HISTORY_MAX_DAYS = 180;

export const getRestockData = async (name: string) => {
  const restockRaw = await prisma.restockAuctionHistory.findMany({
    where: {
      item: {
        name: name,
      },
      type: 'restock',
      owner: {
        not: 'restock-haggle',
      },
      addedAt: {
        gte: new Date(Date.now() - 1000 * 60 * 60 * 24 * HISTORY_MAX_DAYS),
      },
    },
    orderBy: { addedAt: 'desc' },
  });

  const item = await getItem(restockRaw[0]?.item_iid || 0);

  let totalStock = 0;

  const restock: ItemRestockData[] = restockRaw.map((p): ItemRestockData => {
    totalStock += p.stock;
    return {
      internal_id: p.internal_id,
      item_iid: p.item_iid,
      stock: p.stock,
      price: p.price,
      addedAt: p.addedAt.toJSON(),
    };
  });

  return {
    recent: restock.slice(0, 40),
    item: item,
    appearances: restock.length,
    totalStock: totalStock,
    period: HISTORY_MAX_DAYS,
  };
};

/** Trades returned whole (with their items); the counts cover every trade of the window. */
const RECENT_TRADES = 40;

type TradeTarget = { itemIid?: number; itemName?: string };

/** One trade of the window, without its items: what the counts and the relisting need. */
type LightTrade = {
  trade_id: number;
  owner: string;
  /** Relisting identity key; stays server-side. */
  ownerHash: string | null;
  priced: boolean;
  addedAt: Date;
  /** Price of the target item in the trade (its first occurrence), like `findTradeTargetItem`. */
  price: number | null;
};

/**
 * Trade history of an item over the last `HISTORY_MAX_DAYS`: the `RECENT_TRADES` newest trades
 * with their items, and counts over every trade of the window.
 *
 * Two queries: a light pass over every trade of the window (no items, only owner, date, priced
 * flag and the target item's price), which gives the counts and the relisting history, then the
 * newest trades with their items. Loading every trade with all its items and full item records
 * made items with many trades (codestones: ~75k rows, ~57 MB) read tens of MB per call to show 40.
 */
export const getTradeData = async (
  name: string | number,
  onlyPriced = false,
  includeRelisting = false
) => {
  const target: TradeTarget = typeof name === 'string' ? { itemName: name } : { itemIid: name };
  const targetIids =
    typeof name === 'string'
      ? (await prisma.items.findMany({ where: { name }, select: { internal_id: true } })).map(
          (item) => item.internal_id
        )
      : [name];

  const allTrades = targetIids.length ? await loadLightTrades(targetIids, onlyPriced) : [];
  const tradeList = onlyPriced ? allTrades.filter((trade) => !!trade.price) : allTrades;

  const recentTrades = await loadTradesWithItems(
    tradeList.slice(0, RECENT_TRADES).map((trade) => trade.trade_id)
  );

  return {
    recent: includeRelisting ? addRecentRelisting(recentTrades, allTrades, target) : recentTrades,
    total: onlyPriced ? allTrades.length : tradeList.length,
    uniqueOwners: new Set(tradeList.map((trade) => trade.owner)).size,
    priced: tradeList.filter((trade) => trade.priced && !!trade.price).length,
    period: HISTORY_MAX_DAYS,
  };
};

/**
 * Every trade of the window that has one of the items, newest first. The window is filtered on
 * `TradeItems.addedAt` too (written with the trade's own `addedAt`), so the
 * `(item_iid, addedAt, trade_id)` index yields the window's trade ids without reading the
 * item's older trades.
 */
async function loadLightTrades(targetIids: number[], onlyPriced: boolean): Promise<LightTrade[]> {
  const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * HISTORY_MAX_DAYS);
  const iids = Prisma.join(targetIids);
  const rows = await prisma.$queryRaw<
    {
      trade_id: number;
      owner: string;
      ownerHash: string | null;
      priced: boolean | number;
      addedAt: Date | string;
      price: unknown;
    }[]
  >`
    SELECT t.trade_id, t.owner, t.ownerHash, t.priced, t.addedAt,
      (SELECT p.price FROM TradeItems p
        WHERE p.trade_id = t.trade_id AND p.item_iid IN (${iids})
        ORDER BY p.\`order\` LIMIT 1) AS price
    FROM Trades t
    WHERE t.trade_id IN (
        SELECT ti.trade_id FROM TradeItems ti
        WHERE ti.item_iid IN (${iids}) AND ti.addedAt >= ${since}
      )
      AND t.addedAt >= ${since}
      ${onlyPriced ? Prisma.sql`AND t.priced = 1` : Prisma.empty}
    ORDER BY t.addedAt DESC, t.trade_id DESC
  `;

  return rows.map((row) => ({
    trade_id: Number(row.trade_id),
    owner: row.owner,
    ownerHash: row.ownerHash,
    priced: Boolean(Number(row.priced)),
    addedAt: new Date(row.addedAt),
    price: Number(row.price ?? 0) || null,
  }));
}

/** The trades with their items, in the order of `tradeIds`. */
async function loadTradesWithItems(tradeIds: number[]): Promise<TradeData[]> {
  if (!tradeIds.length) return [];
  const tradeRaw = await prisma.trades.findMany({
    where: { trade_id: { in: tradeIds } },
    include: {
      items: {
        include: {
          item: { select: { name: true, image: true, image_id: true } },
        },
      },
    },
  });

  const byId = new Map(
    tradeRaw.map((p): [number, TradeData] => [
      p.trade_id,
      {
        trade_id: p.trade_id,
        owner: p.owner,
        priced: p.priced,
        hash: p.hash,
        instantBuy: p.instantBuy || null,
        createdAt: p.createdAt ? p.createdAt.toJSON() : null,
        items: p.items.map((i) => ({
          internal_id: i.internal_id,
          trade_id: i.trade_id,
          name: i.item?.name || '',
          image: i.item?.image || '',
          image_id: i.item?.image_id || '',
          item_iid: i.item_iid || null,
          price: i.price?.toNumber() || null,
          order: i.order,
          addedAt: i.addedAt.toJSON(),
          amount: i.amount,
        })),
        wishlist: p.wishlist,
        processed: p.processed,
        addedAt: p.addedAt.toJSON(),
      },
    ])
  );
  return tradeIds.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Relisting history of the recent trades. A relisting only depends on the same owner's earlier
 * trades of the item, so `addTradeRelistingHistory` runs over the light trades of the owners
 * shown, each reduced to the target item.
 */
function addRecentRelisting(
  recentTrades: TradeData[],
  allTrades: LightTrade[],
  target: TradeTarget
): TradeData[] {
  const ownerHashes = new Map(allTrades.map((trade) => [trade.trade_id, trade.ownerHash]));
  const shownOwners = new Set(recentTrades.map((trade) => ownerHashes.get(trade.trade_id)));
  const ownerTrades: TradeData[] = allTrades
    .filter((trade) => trade.ownerHash && shownOwners.has(trade.ownerHash))
    .map((trade) => {
      const addedAt = trade.addedAt.toJSON();
      return {
        trade_id: trade.trade_id,
        owner: trade.owner,
        wishlist: '',
        addedAt,
        processed: false,
        priced: trade.priced,
        hash: null,
        items: [
          {
            internal_id: 0,
            trade_id: trade.trade_id,
            name: target.itemName ?? '',
            image: '',
            image_id: '',
            item_iid: target.itemIid ?? null,
            order: 0,
            amount: 1,
            addedAt,
            price: trade.price,
          },
        ],
      };
    });

  const relistingById = new Map(
    addTradeRelistingHistory(ownerTrades, target, ownerHashes).map((trade) => [
      trade.trade_id,
      trade.items[0].relisting,
    ])
  );

  return recentTrades.map((trade) => {
    const relisting = relistingById.get(trade.trade_id);
    if (!relisting) return trade;
    const targetItem = findTradeTargetItem(trade, target);
    return {
      ...trade,
      items: trade.items.map((item) => (item === targetItem ? { ...item, relisting } : item)),
    };
  });
}
