import type { ItemV2For, RestockSession } from '@types';
import type { ShopRankingEntry } from '@utils/restock';

export type DashboardTip = {
  _id: string;
  tag: string;
  href: string;
};

export type RestockDashboardItem = ItemV2For<'card'>;

export type RestockDashboardItemEvent = {
  item: RestockDashboardItem;
  click: RestockSession['clicks'][0];
  restockItem: RestockSession['items'][0];
};

export type RestockPastSummary = {
  estRevenue: number;
  estProfit: number | null;
  totalBoughtCount: number;
  totalClicks: number;
  avgReactionTime: number;
  avgRefreshTime: number;
  totalLostValue: number;
  fastestBuyTimediff: number | null;
  durationCount: number;
  totalHaggled: number;
};

export type RestockDashboardStats = {
  startDate: number;
  endDate: number;
  durationCount: number;
  shopList: number[];
  shopRanking: ShopRankingEntry[];
  mostPopularShop: {
    shopId: number;
    durationCount: number;
  };
  totalSessions: number;
  mostExpensiveBought: {
    name: string;
    price: number | null;
    colorHex: string | null;
  } | null;
  mostExpensiveLost: {
    name: string;
    price: number | null;
  } | null;
  totalRefreshes: number;
  totalSpent: number | null;
  estProfit: number | null;
  totalHaggled: number;
  totalLost: {
    count: number;
    value: number;
  };
  totalBought: {
    count: number;
    value: number;
  };
  estRevenue: number;
  avgRefreshTime: number;
  avgReactionTime: number;
  totalClicks: number;
  hottestRestocks: RestockDashboardItem[];
  hottestBought: RestockDashboardItemEvent[];
  worstBaits: RestockDashboardItemEvent[];
  hottestLost: RestockDashboardItemEvent[];
  fastestBuy: {
    itemName: string;
    timediff: number;
    timestamp: number;
  } | null;
  favoriteItem: {
    itemName: string | null;
    count: number;
  };
  unknownPrices: number;
};

export type RestockStatsSummary = Omit<
  RestockDashboardStats,
  'hottestRestocks' | 'hottestBought' | 'hottestLost' | 'worstBaits' | 'shopRanking' | 'shopList'
>;

export type RestockSummaryStyle = 'receipt' | 'stamps' | 'shopkeeper' | 'wide';

export type RestockSummaryItem = {
  name: string;
  imageId: string | null;
  price: number | null;
  rarity: number | null;
  boughtInMs: number | null;
};

export type RestockSummaryStats = {
  estProfit: number | null;
  estRevenue: number;
  itemsBought: number;
  totalClicks: number;
  totalRefreshes: number;
  durationMs: number;
  fastestBuyMs: number | null;
  favoriteShopId: number;
  lostCount: number;
  lostValue: number;
  hottestBought: RestockSummaryItem[];
};

export type RestockDashboardStatsResult = {
  currentStats: RestockDashboardStats | null;
  pastSummary: RestockPastSummary | null;
  availableShopIds: number[];
};
