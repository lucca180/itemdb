import 'server-only';

import { differenceInMilliseconds } from 'date-fns';
import { countBy, maxBy } from 'lodash';
import { ItemService } from '@services/ItemService';
import type { RestockSession } from '@types';
import { getNpPriceValue, getRestockProfitV2 } from '@utils/item/v2';
import prisma from '@utils/prisma';
import {
  compareShopRankingEntries,
  getMergedDuration,
  getSessionActiveIntervals,
  type ShopRankingEntry,
  type TimeInterval,
} from '@utils/restock';
import { getRestockPrice, removeOutliers } from '@utils/utils';
import type {
  RestockDashboardItem,
  RestockDashboardItemEvent,
  RestockDashboardStats,
  RestockDashboardStatsResult,
  RestockPastSummary,
} from './types';

type RawRestockSessionRow = {
  startedAt: Date;
  endedAt: Date;
  shop_id: number;
  sessionText: string | null;
};

type ParsedRestockSession = {
  startedAt: Date;
  endedAt: Date;
  shopId: number;
  session: RestockSession;
};

export type GetRestockDashboardStatsParams = {
  userId: string;
  startDate?: number;
  endDate?: number;
  shopId?: number;
  limit?: number;
};

export async function getRestockDashboardStats(
  params: GetRestockDashboardStatsParams
): Promise<RestockDashboardStatsResult> {
  const { userId, startDate, endDate, shopId, limit } = params;
  let queryStartDate = startDate;

  if (startDate !== undefined && endDate !== undefined) {
    const periodLength = endDate - startDate;
    queryStartDate = startDate - periodLength;
  } else if (startDate !== undefined && endDate === undefined) {
    const diff = differenceInMilliseconds(Date.now(), new Date(startDate));
    queryStartDate = startDate - diff;
  }

  const hasShopFilter = shopId !== undefined && Number.isFinite(shopId);

  const [sessions, allPeriodShops] = await Promise.all([
    prisma.restockSession.findMany({
      where: {
        user_id: userId,
        startedAt: {
          gte: queryStartDate !== undefined ? new Date(queryStartDate) : undefined,
          lte: endDate !== undefined ? new Date(endDate) : undefined,
        },
        shop_id: hasShopFilter ? shopId : undefined,
      },
      orderBy: {
        startedAt: 'desc',
      },
      take: limit,
      select: {
        sessionText: true,
        startedAt: true,
        endedAt: true,
        shop_id: true,
      },
    }),
    // When filtered to a single shop, still return all shops active in the period so the selector stays populated.
    hasShopFilter
      ? prisma.restockSession.findMany({
          where: {
            user_id: userId,
            startedAt: {
              gte: startDate !== undefined ? new Date(startDate) : undefined,
              lte: endDate !== undefined ? new Date(endDate) : undefined,
            },
          },
          distinct: ['shop_id'],
          select: {
            shop_id: true,
          },
        })
      : Promise.resolve(null),
  ]);

  const currentStatsStartDate = startDate !== undefined ? new Date(startDate) : null;
  const currentRaw = currentStatsStartDate
    ? sessions.filter((x) => x.startedAt >= currentStatsStartDate)
    : sessions;

  const availableShopIds = allPeriodShops
    ? allPeriodShops.map((row) => row.shop_id)
    : [...new Set(currentRaw.map((row) => row.shop_id))];

  if (!currentRaw.length) {
    return {
      currentStats: null,
      pastSummary: null,
      availableShopIds,
    };
  }

  const pastRaw = currentStatsStartDate
    ? sessions.filter((x) => x.startedAt < currentStatsStartDate)
    : [];

  const currentSessions = prepareSessions(currentRaw);
  const pastSessions = pastRaw.length ? prepareSessions(pastRaw) : [];

  const currentItemIds = new Set<string>();
  const allItemIds = new Set<string>();

  for (const { session } of currentSessions) {
    for (const item of Object.values(session.items)) {
      if (!item.item_id) continue;
      const id = String(item.item_id);
      currentItemIds.add(id);
      allItemIds.add(id);
    }
    for (const click of session.clicks) {
      if (!click.item_id) continue;
      const id = String(click.item_id);
      currentItemIds.add(id);
      allItemIds.add(id);
    }
  }

  // Past summary only needs clicked items (never renders hottestRestocks).
  for (const { session } of pastSessions) {
    for (const click of session.clicks) {
      if (!click.item_id) continue;
      allItemIds.add(String(click.item_id));
    }
  }

  const allItemsData =
    allItemIds.size > 0
      ? await ItemService.getManyItems(
          { type: 'item_id', data: [...allItemIds] },
          { intent: 'card', cached: true }
        )
      : {};

  const currentStats = computeDashboardStats(currentSessions, currentItemIds, allItemsData);
  const pastSummary = pastSessions.length ? computePastSummary(pastSessions, allItemsData) : null;

  return {
    currentStats,
    pastSummary,
    availableShopIds: allPeriodShops ? availableShopIds : currentStats.shopList,
  };
}

function prepareSessions(rawSessions: RawRestockSessionRow[]): ParsedRestockSession[] {
  const deDuplicated = removeDuplicatedSessions(rawSessions);
  const parsed: ParsedRestockSession[] = [];

  for (const raw of deDuplicated) {
    if (!raw.sessionText) continue;
    let session = JSON.parse(raw.sessionText) as RestockSession | string;
    if (typeof session === 'string') {
      session = JSON.parse(session) as RestockSession;
    }

    parsed.push({
      startedAt: raw.startedAt,
      endedAt: raw.endedAt,
      shopId: raw.shop_id,
      session,
    });
  }

  return parsed;
}

function computeDashboardStats(
  sessions: ParsedRestockSession[],
  currentItemIds: Set<string>,
  allItemsData: Record<string, RestockDashboardItem>
): RestockDashboardStats {
  const allShops: Record<number, number> = {};
  const allIntervals: TimeInterval[] = [];
  const shopIntervals: Record<number, TimeInterval[]> = {};
  const shopRankingMap: Record<number, ShopRankingEntry> = {};
  const allBought: RestockDashboardItemEvent[] = [];
  const allLost: RestockDashboardItemEvent[] = [];
  const allBaits: RestockDashboardItemEvent[] = [];

  let startDate = Infinity;
  let endDate = 0;
  let totalSessions = 0;
  let totalRefreshes = 0;
  let totalClicks = 0;
  let totalSpent = 0;
  let hasSpent = false;
  let estRevenue = 0;
  let totalHaggled = 0;
  let unknownPrices = 0;

  const totalBought = { count: 0, value: 0 };
  const totalLost = { count: 0, value: 0 };

  let mostExpensiveBought: RestockDashboardStats['mostExpensiveBought'] = null;
  let mostExpensiveLost: RestockDashboardStats['mostExpensiveLost'] = null;
  let fastestBuy: RestockDashboardStats['fastestBuy'] = null;

  let refreshTotalTime: number[] = [];
  let reactionTotalTime: number[] = [];

  for (const { startedAt, endedAt, shopId, session } of sessions) {
    startDate = Math.min(startDate, new Date(startedAt).getTime());
    endDate = Math.max(endDate, new Date(endedAt).getTime());

    // only the stretches with refreshes count, gaps over 5 min are idle time
    const intervals = getSessionActiveIntervals(
      new Date(startedAt).getTime(),
      new Date(endedAt).getTime(),
      session.refreshes
    );
    allIntervals.push(...intervals);
    (shopIntervals[shopId] ??= []).push(...intervals);

    const shopRankingEntry = getShopRankingEntry(shopRankingMap, shopId);
    shopRankingEntry.totalSessions++;
    shopRankingEntry.totalClicks += session.clicks.length;

    totalRefreshes += session.refreshes.length;
    totalSessions++;
    totalClicks += session.clicks.length;

    let sessionRefreshTime: number[] = [];
    for (let i = 1; i < session.refreshes.length; i++) {
      sessionRefreshTime.push(
        differenceInMilliseconds(new Date(session.refreshes[i]), new Date(session.refreshes[i - 1]))
      );
    }

    sessionRefreshTime = removeOutliers(sessionRefreshTime, 0.5);
    if (sessionRefreshTime.length) refreshTotalTime.push(...sessionRefreshTime);

    const sessionReactionTime: number[] = [];
    for (const click of session.clicks) {
      const item = session.items[click.restock_id];
      const time = click.haggle_timestamp || click.soldOut_timestamp;
      if (!item || !time) continue;
      sessionReactionTime.push(
        Math.abs(differenceInMilliseconds(new Date(time), new Date(item.timestamp)))
      );
    }

    if (sessionReactionTime.length) {
      const cleaned = removeOutliers(sessionReactionTime, 1);
      const avgRt = cleaned.reduce((a, b) => a + b, 0) / cleaned.length;
      reactionTotalTime.push(...sessionReactionTime.filter((x) => x <= avgRt));
    }
  }

  // merge overlapping sessions (simultaneous tabs) so the same time isn't counted twice
  const durationCount = getMergedDuration(allIntervals);

  for (const shopId of Object.keys(shopIntervals).map(Number)) {
    const duration = getMergedDuration(shopIntervals[shopId]);
    allShops[shopId] = duration;
    getShopRankingEntry(shopRankingMap, shopId).durationCount = duration;
  }

  const shopKeys = Object.keys(allShops).map(Number);
  const mostPopularShopId = shopKeys.length
    ? shopKeys.reduce((a, b) => (allShops[a] > allShops[b] ? a : b), shopKeys[0])
    : 0;

  refreshTotalTime = removeOutliers(refreshTotalTime, 1);
  const avgRefreshTime = refreshTotalTime.length
    ? refreshTotalTime.reduce((a, b) => a + b, 0) / refreshTotalTime.length
    : 0;

  reactionTotalTime = removeOutliers(reactionTotalTime, 1);
  const avgReactionTime = reactionTotalTime.length
    ? reactionTotalTime.reduce((a, b) => a + b, 0) / reactionTotalTime.length
    : 0;

  for (const { shopId, session } of sessions) {
    const resolvedShopId = Number.isFinite(shopId) ? shopId : getSessionShopId(session);
    const shopRankingEntry = getShopRankingEntry(shopRankingMap, resolvedShopId);

    for (const click of session.clicks) {
      const item = allItemsData[String(click.item_id)];
      if (!item) continue;

      let restockItem = session.items[click.restock_id];
      if (!restockItem) {
        const inferredTimestamp = (click.haggle_timestamp || click.soldOut_timestamp || 0) - 1;
        if (inferredTimestamp < 0) continue;

        restockItem = {
          item_id: click.item_id,
          timestamp: inferredTimestamp,
          notTrust: true,
        };
        session.items[click.restock_id] = restockItem;
      }

      const itemPrice = getNpPriceValue(item.price);
      if (!itemPrice) unknownPrices++;

      const buyVal = Number(click.buy_price ?? restockItem.stock_price ?? 0);

      if (click.buy_timestamp) {
        if (click.buy_timestamp < restockItem.timestamp) continue;

        totalBought.count++;
        totalBought.value += itemPrice ?? 0;
        shopRankingEntry.totalBought.count++;
        shopRankingEntry.totalBought.value += itemPrice ?? 0;

        if (!mostExpensiveBought || (itemPrice ?? 0) >= (mostExpensiveBought.price ?? 0)) {
          mostExpensiveBought = {
            name: item.name,
            price: itemPrice,
            colorHex: item.colorHex,
          };
        }

        allBought.push({ item, click, restockItem });

        let profit = getRestockProfitV2(item, false, click.buy_timestamp);
        if (buyVal && itemPrice) profit = itemPrice - buyVal;
        if (profit !== null && profit <= 0) {
          allBaits.push({ item, click, restockItem });
        }

        estRevenue += itemPrice ?? 0;
        shopRankingEntry.estRevenue += itemPrice ?? 0;

        hasSpent = true;
        totalSpent += buyVal;
        shopRankingEntry.totalSpent += buyVal;

        if (buyVal) {
          const restockVal =
            restockItem.stock_price ??
            getRestockPrice(
              { category: item.category, rarity: item.rarity, estVal: item.estVal },
              false,
              restockItem.timestamp
            )?.[0];

          if (restockVal && restockVal > buyVal) {
            totalHaggled += restockVal - buyVal;
          }
        }

        const time = differenceInMilliseconds(
          new Date(click.buy_timestamp),
          new Date(restockItem.timestamp)
        );

        if (!restockItem.notTrust && (!fastestBuy || fastestBuy.timediff > time)) {
          fastestBuy = {
            itemName: item.name,
            timediff: time,
            timestamp: click.buy_timestamp,
          };
        }
      } else {
        totalLost.count++;
        totalLost.value += itemPrice ?? 0;
        shopRankingEntry.totalLost.count++;
        shopRankingEntry.totalLost.value += itemPrice ?? 0;

        if (click.soldOut_timestamp && click.soldOut_timestamp < restockItem.timestamp) continue;

        if (!mostExpensiveLost || (itemPrice ?? 0) >= (mostExpensiveLost.price ?? 0)) {
          mostExpensiveLost = {
            name: item.name,
            price: itemPrice,
          };
        }

        allLost.push({ item, click, restockItem });
      }
    }
  }

  let favoriteItem: RestockDashboardStats['favoriteItem'] = { itemName: null, count: 0 };
  if (allBought.length) {
    const frequencyMap = countBy(allBought, (entry) => entry.item.internal_id);
    const mostFrequentId = maxBy(Object.keys(frequencyMap), (key) => frequencyMap[key]);
    if (mostFrequentId) {
      const found = allBought.find((entry) => entry.item.internal_id === Number(mostFrequentId));
      favoriteItem = {
        itemName: found?.item.name ?? null,
        count: frequencyMap[mostFrequentId],
      };
    }
  }

  const hottestRestocks: RestockDashboardItem[] = [];
  for (const id of currentItemIds) {
    const item = allItemsData[id];
    if (item) hottestRestocks.push(item);
  }
  hottestRestocks.sort((a, b) => (getNpPriceValue(b.price) ?? 0) - (getNpPriceValue(a.price) ?? 0));

  const hottestBought = allBought
    .sort((a, b) => (getNpPriceValue(b.item.price) ?? 0) - (getNpPriceValue(a.item.price) ?? 0))
    .slice(0, 10);

  const hottestLost = allLost
    .sort((a, b) => (getNpPriceValue(b.item.price) ?? 0) - (getNpPriceValue(a.item.price) ?? 0))
    .slice(0, 10);

  const worstBaits = allBaits
    .sort(
      (a, b) =>
        (getItemProfitOnDate(a.click, a.item) ?? 0) - (getItemProfitOnDate(b.click, b.item) ?? 0)
    )
    .slice(0, 10);

  const shopRanking = Object.values(shopRankingMap)
    .map((entry) => ({
      ...entry,
      estProfit: entry.totalSpent ? entry.estRevenue - entry.totalSpent : null,
      successRate: entry.totalClicks ? (entry.totalBought.count / entry.totalClicks) * 100 : 0,
    }))
    .sort(compareShopRankingEntries);

  const finalSpent = hasSpent ? totalSpent : null;
  const estProfit = finalSpent ? estRevenue - finalSpent : null;

  return {
    startDate: Number.isFinite(startDate) ? startDate : 0,
    endDate,
    durationCount,
    shopList: shopKeys,
    shopRanking,
    mostPopularShop: {
      shopId: mostPopularShopId,
      durationCount: allShops[mostPopularShopId] ?? 0,
    },
    totalSessions,
    mostExpensiveBought,
    mostExpensiveLost,
    totalRefreshes,
    totalSpent: finalSpent,
    estProfit,
    totalHaggled,
    totalLost,
    totalBought,
    estRevenue,
    avgRefreshTime,
    avgReactionTime,
    totalClicks,
    hottestRestocks: hottestRestocks.slice(0, 16),
    hottestBought,
    worstBaits,
    hottestLost,
    fastestBuy,
    favoriteItem,
    unknownPrices,
  };
}

function computePastSummary(
  sessions: ParsedRestockSession[],
  allItemsData: Record<string, RestockDashboardItem>
): RestockPastSummary {
  const allIntervals: TimeInterval[] = [];
  let totalClicks = 0;
  let totalBoughtCount = 0;
  let totalLostValue = 0;
  let estRevenue = 0;
  let totalSpent = 0;
  let hasSpent = false;
  let totalHaggled = 0;
  let fastestBuyTimediff: number | null = null;

  let refreshTotalTime: number[] = [];
  let reactionTotalTime: number[] = [];

  for (const { startedAt, endedAt, session } of sessions) {
    allIntervals.push(
      ...getSessionActiveIntervals(
        new Date(startedAt).getTime(),
        new Date(endedAt).getTime(),
        session.refreshes
      )
    );
    totalClicks += session.clicks.length;

    let sessionRefreshTime: number[] = [];
    for (let i = 1; i < session.refreshes.length; i++) {
      sessionRefreshTime.push(
        differenceInMilliseconds(new Date(session.refreshes[i]), new Date(session.refreshes[i - 1]))
      );
    }

    sessionRefreshTime = removeOutliers(sessionRefreshTime, 0.5);
    if (sessionRefreshTime.length) refreshTotalTime.push(...sessionRefreshTime);

    const sessionReactionTime: number[] = [];
    for (const click of session.clicks) {
      const item = session.items[click.restock_id];
      const time = click.haggle_timestamp || click.soldOut_timestamp;
      if (!item || !time) continue;
      sessionReactionTime.push(
        Math.abs(differenceInMilliseconds(new Date(time), new Date(item.timestamp)))
      );
    }

    if (sessionReactionTime.length) {
      const cleaned = removeOutliers(sessionReactionTime, 1);
      const avgRt = cleaned.reduce((a, b) => a + b, 0) / cleaned.length;
      reactionTotalTime.push(...sessionReactionTime.filter((x) => x <= avgRt));
    }

    for (const click of session.clicks) {
      const item = allItemsData[String(click.item_id)];
      if (!item) continue;

      let restockItem = session.items[click.restock_id];
      if (!restockItem) {
        const inferredTimestamp = (click.haggle_timestamp || click.soldOut_timestamp || 0) - 1;
        if (inferredTimestamp < 0) continue;

        restockItem = {
          item_id: click.item_id,
          timestamp: inferredTimestamp,
          notTrust: true,
        };
      }

      const itemPrice = getNpPriceValue(item.price);
      const buyVal = Number(click.buy_price ?? restockItem.stock_price ?? 0);

      if (click.buy_timestamp) {
        if (click.buy_timestamp < restockItem.timestamp) continue;

        totalBoughtCount++;
        estRevenue += itemPrice ?? 0;

        hasSpent = true;
        totalSpent += buyVal;

        if (buyVal) {
          const restockVal =
            restockItem.stock_price ??
            getRestockPrice(
              { category: item.category, rarity: item.rarity, estVal: item.estVal },
              false,
              restockItem.timestamp
            )?.[0];

          if (restockVal && restockVal > buyVal) {
            totalHaggled += restockVal - buyVal;
          }
        }

        if (!restockItem.notTrust) {
          const time = differenceInMilliseconds(
            new Date(click.buy_timestamp),
            new Date(restockItem.timestamp)
          );
          if (fastestBuyTimediff === null || time < fastestBuyTimediff) {
            fastestBuyTimediff = time;
          }
        }
      } else {
        totalLostValue += itemPrice ?? 0;
      }
    }
  }

  refreshTotalTime = removeOutliers(refreshTotalTime, 1);
  const avgRefreshTime = refreshTotalTime.length
    ? refreshTotalTime.reduce((a, b) => a + b, 0) / refreshTotalTime.length
    : 0;

  reactionTotalTime = removeOutliers(reactionTotalTime, 1);
  const avgReactionTime = reactionTotalTime.length
    ? reactionTotalTime.reduce((a, b) => a + b, 0) / reactionTotalTime.length
    : 0;

  const finalSpent = hasSpent ? totalSpent : null;
  const estProfit = finalSpent ? estRevenue - finalSpent : null;

  return {
    estRevenue,
    estProfit,
    totalBoughtCount,
    totalClicks,
    avgReactionTime,
    avgRefreshTime,
    totalLostValue,
    fastestBuyTimediff,
    durationCount: getMergedDuration(allIntervals),
    totalHaggled,
  };
}

function removeDuplicatedSessions(sessions: RawRestockSessionRow[]): RawRestockSessionRow[] {
  const sessionMap: Record<string, RawRestockSessionRow> = {};

  for (const session of sessions) {
    const key = `${session.startedAt.toJSON()}_${session.shop_id}`;
    if (!sessionMap[key] || session.endedAt > sessionMap[key].endedAt) {
      sessionMap[key] = session;
    }
  }

  return Object.values(sessionMap);
}

function getItemProfitOnDate(
  click: RestockSession['clicks'][0],
  item: RestockDashboardItem
): number | null {
  const itemPrice = getNpPriceValue(item.price);
  if (click.buy_price && itemPrice) {
    return itemPrice - click.buy_price;
  }

  return getRestockProfitV2(item, false, click.buy_timestamp ?? undefined);
}

function getSessionShopId(session: RestockSession): number {
  if ((session.shopId as unknown) === 'attic') return -1;
  if ((session.shopId as unknown) === 'igloo') return -2;

  return Number(session.shopId);
}

function getShopRankingEntry(
  shopRankingMap: Record<number, ShopRankingEntry>,
  shopId: number
): ShopRankingEntry {
  if (!shopRankingMap[shopId]) {
    shopRankingMap[shopId] = {
      shopId,
      durationCount: 0,
      totalSessions: 0,
      totalClicks: 0,
      totalBought: {
        count: 0,
        value: 0,
      },
      totalLost: {
        count: 0,
        value: 0,
      },
      totalSpent: 0,
      estRevenue: 0,
      estProfit: null,
      successRate: 0,
    };
  }

  return shopRankingMap[shopId];
}
