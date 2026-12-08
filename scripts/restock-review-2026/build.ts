/**
 * Restock Review 2026, stage 3 (offline, no DB): builds each user's review from extract.jsonl and
 * lookup.json, then the community percentiles and restocker types. Writes reviews.jsonl and the
 * community summary (app/[locale]/review/restock-community-2026.json, or community.json in --out).
 * Safe to rerun as often as needed.
 *
 *   yarn tsx scripts/restock-review-2026/build.ts [--out=dir]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  RESTOCKER_TYPES,
  RestockReviewData,
  ReviewItem,
  RestockerType,
} from '@components/Hubs/RestockReview/mockData';
import {
  BIG_HIT_PROFIT,
  END_MS,
  ExtractRecord,
  FILES,
  Lookup,
  MIN_PRICED_BUYS,
  PERIOD_END,
  PERIOD_START,
  SMALL_PROFIT,
  YEAR,
  log,
  percentileOf,
  pickType,
  readJsonl,
  toNstDate,
} from './shared';

/**
 * What gets saved per user. Only users with at least one buy get the Restock chapter; even so,
 * some have no trusted buy (fastest), no sold-out click (biggest loss) or no profitable day.
 */
export type BatchReview = Omit<RestockReviewData, 'fastest' | 'bestDay'> & {
  fastest: RestockReviewData['fastest'] | null;
  bestDay: RestockReviewData['bestDay'] | null;
  /** Buys with a known price and a known paid value (the base of Big Hits / Honest Work). */
  pricedBuys: number;
};

const DAY_MS = 86_400_000;
/** A price added up to this long after the buy still counts when there is none before it. */
const PRICE_AHEAD_MS = 30 * DAY_MS;
/** The fastest buy ignores gaps shorter than this between the restock and the buy. */
const MIN_FASTEST_MS = 100;

const lookup = JSON.parse(readFileSync(FILES.lookup, 'utf8')) as Lookup;
const records = readJsonl<ExtractRecord>(FILES.extract).filter((r) => r.sessions > 0);

/** The last confirmed price at `ms`; the first one after it (up to 30 days) for new items. */
const priceAt = (itemId: number, ms: number): number | null => {
  const prices = lookup.prices[itemId];
  if (!prices?.length) return null;
  let lo = 0;
  let hi = prices.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (prices[mid][0] <= ms) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0) return prices[lo - 1][1];
  return prices[0][0] - ms <= PRICE_AHEAD_MS ? prices[0][1] : null;
};

const toItem = (itemId: number, price: number | null): ReviewItem | null => {
  const item = lookup.items[itemId];
  return item ? { name: item.name, image: item.image, price: price ?? 0 } : null;
};

const days = Array.from(
  { length: Math.round((Date.parse(PERIOD_END) - Date.parse(PERIOD_START)) / DAY_MS) + 1 },
  (_, i) => new Date(Date.parse(PERIOD_START) + i * DAY_MS).toISOString().slice(0, 10)
);

const quantile = (sorted: number[], p: number) => sorted[Math.floor(p * (sorted.length - 1))];
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

const buildUser = (record: ExtractRecord) => {
  const buys = record.buys
    .filter(([id]) => lookup.items[id])
    .map(([id, buyMs, restockMs, paid, shopId, trusted]) => {
      const price = priceAt(id, buyMs);
      return {
        id,
        buyMs,
        restockMs,
        paid,
        shopId,
        trusted,
        price,
        profit: paid && price ? price - paid : null,
      };
    });
  const lost = record.lost
    .filter(([id]) => lookup.items[id])
    .map(([id, ms]) => ({ id, price: priceAt(id, ms) }));

  // no buys, no Restock chapter
  if (!buys.length) return null;

  // favorite: most bought item, ties to the pricier one; price at the end of the period
  const counts = new Map<number, number>();
  for (const buy of buys) counts.set(buy.id, (counts.get(buy.id) ?? 0) + 1);
  const favoriteId = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || (priceAt(b[0], END_MS) ?? 0) - (priceAt(a[0], END_MS) ?? 0)
  )[0];
  const favoriteItem = toItem(favoriteId[0], priceAt(favoriteId[0], END_MS))!;

  // most valuable purchases, one per item, price at the time of the purchase
  const topBought: ReviewItem[] = [];
  const seen = new Set<number>();
  for (const buy of [...buys].sort((a, b) => (b.price ?? 0) - (a.price ?? 0))) {
    if (topBought.length >= 5 || !buy.price) break;
    if (seen.has(buy.id)) continue;
    seen.add(buy.id);
    topBought.push(toItem(buy.id, buy.price)!);
  }

  // gaps under 100 ms are recording artifacts (the next fastest buy is usually 2-4 s)
  const fastestBuy = buys
    .filter((buy) => buy.trusted && buy.buyMs - buy.restockMs >= MIN_FASTEST_MS)
    .reduce<(typeof buys)[number] | null>(
      (best, buy) =>
        !best || buy.buyMs - buy.restockMs < best.buyMs - best.restockMs ? buy : best,
      null
    );

  const biggestLost = lost.reduce<(typeof lost)[number] | null>(
    (best, item) => (!best || (item.price ?? 0) > (best.price ?? 0) ? item : best),
    null
  );

  // heatmap: 0 = no session; 1-4 = quartiles of the day profit among the user's active days
  const dayProfit: Record<string, number> = {};
  for (const buy of buys) {
    if (buy.profit == null) continue;
    const day = toNstDate(buy.buyMs);
    dayProfit[day] = (dayProfit[day] ?? 0) + buy.profit;
  }
  const active = new Set(record.activeDays);
  const activeProfits = days
    .filter((day) => active.has(day))
    .map((day) => dayProfit[day] ?? 0)
    .sort((a, b) => a - b);
  const cuts = [0.25, 0.5, 0.75].map((p) => quantile(activeProfits, p));
  const daily = days.map((day) => {
    if (!active.has(day)) return 0;
    const profit = dayProfit[day] ?? 0;
    if (profit <= 0) return 1;
    return 1 + cuts.filter((cut) => profit > cut).length;
  });
  const bestDayEntry = Object.entries(dayProfit)
    .filter(([day]) => active.has(day))
    .sort((a, b) => b[1] - a[1])[0];

  const priced = buys.filter((buy) => buy.profit != null);
  const shops = Object.entries(record.shopMs).sort((a, b) => b[1] - a[1]);
  const shopTotal = shops.reduce((sum, [, ms]) => sum + ms, 0);

  const review: BatchReview = {
    year: YEAR,
    username: lookup.usernames[record.user_id] ?? '',
    periodStart: PERIOD_START,
    periodEnd: PERIOD_END,
    hours: round(record.activeMs / 3_600_000),
    sessions: record.sessions,
    shops: shops.length,
    refreshes: record.refreshes,
    topShops: shops
      .slice(0, 3)
      .map(([id, ms]) => ({ id: Number(id), hours: round(ms / 3_600_000) })),
    topShopShare: shopTotal ? round(shops[0][1] / shopTotal, 3) : 0,
    favorite: { item: favoriteItem, count: favoriteId[1] },
    topBought,
    totalBoughtValue: buys.reduce((sum, buy) => sum + (buy.price ?? 0), 0),
    fastest: fastestBuy
      ? {
          item: toItem(fastestBuy.id, fastestBuy.price)!,
          shopId: fastestBuy.shopId,
          seconds: round((fastestBuy.buyMs - fastestBuy.restockMs) / 1000),
        }
      : null,
    avgReactionSeconds: record.avgReactionMs == null ? 0 : round(record.avgReactionMs / 1000),
    // null = nothing sold out on the user ("nothing got away"); price 0 = lost, but unpriced
    biggestLoss: biggestLost ? toItem(biggestLost.id, biggestLost.price) : null,
    lostCount: lost.length,
    lostValue: lost.reduce((sum, item) => sum + (item.price ?? 0), 0),
    avgSessionMinutes: Math.round(record.avgSessionMinutes),
    bigHitShare: priced.length
      ? round(priced.filter((b) => b.profit! >= BIG_HIT_PROFIT).length / priced.length, 3)
      : 0,
    smallProfitShare: priced.length
      ? round(priced.filter((b) => b.profit! < SMALL_PROFIT).length / priced.length, 3)
      : 0,
    pricedBuys: priced.length,
    daily,
    bestDay:
      bestDayEntry && bestDayEntry[1] > 0
        ? { date: bestDayEntry[0], value: bestDayEntry[1] }
        : null,
    // community parts are filled below
    percentiles: { reaction: 0, hours: 0, shops: 0 },
    communitySize: 0,
    typeScores: {},
    type: 'explorer',
  };

  return { record, review };
};

// only users with buys: they are the Restock chapter and the community it compares with
const users = records.map(buildUser).filter((user) => user !== null);
const sorted = (values: number[]) => [...values].sort((a, b) => a - b);

// type metric per user, higher is better; null = no score for that type
const typeValue = ({ record, review }: (typeof users)[number], type: RestockerType) => {
  const enough = review.pricedBuys >= MIN_PRICED_BUYS;
  switch (type) {
    case 'bighits':
      return enough ? review.bigHitShare : null;
    case 'honest':
      return enough ? review.smallProfitShare : null;
    case 'sniper':
      return record.avgReactionMs == null ? null : -record.avgReactionMs;
    case 'marathoner':
      return record.avgSessionMinutes;
    case 'loyal':
      return review.topShopShare;
    case 'explorer':
      return review.shops;
  }
};

// loyal and explorer follow the volume, so they compare within the same quartile of sessions
const BANDED: RestockerType[] = ['loyal', 'explorer'];
const sessionCuts = [0.25, 0.5, 0.75].map((p) =>
  quantile(sorted(users.map((u) => u.record.sessions)), p)
);
const bandOf = (sessions: number) => sessionCuts.filter((cut) => sessions > cut).length;

const pools = new Map<string, number[]>();
const poolKey = (type: RestockerType, band: number) =>
  BANDED.includes(type) ? `${type}:${band}` : type;
for (const user of users) {
  const band = bandOf(user.record.sessions);
  for (const type of RESTOCKER_TYPES) {
    const value = typeValue(user, type);
    if (value == null) continue;
    const key = poolKey(type, band);
    if (!pools.has(key)) pools.set(key, []);
    pools.get(key)!.push(value);
  }
}
for (const values of pools.values()) values.sort((a, b) => a - b);

// community slide: reaction (faster is better), hours and shops against everyone
const reactionPool = sorted(
  users.filter((u) => u.record.avgReactionMs != null).map((u) => -u.record.avgReactionMs!)
);
const hoursPool = sorted(users.map((u) => u.review.hours));
const shopsPool = sorted(users.map((u) => u.review.shops));

const typeCounts: Partial<Record<RestockerType, number>> = {};
const lines: string[] = [];

for (const user of users) {
  const { record, review } = user;
  const band = bandOf(record.sessions);

  for (const type of RESTOCKER_TYPES) {
    const value = typeValue(user, type);
    if (value != null)
      review.typeScores[type] = percentileOf(pools.get(poolKey(type, band))!, value);
  }
  review.type = pickType(review.typeScores);
  typeCounts[review.type] = (typeCounts[review.type] ?? 0) + 1;

  review.percentiles = {
    reaction: record.avgReactionMs == null ? 0 : percentileOf(reactionPool, -record.avgReactionMs),
    hours: percentileOf(hoursPool, review.hours),
    shops: percentileOf(shopsPool, review.shops),
  };
  review.communitySize = users.length;

  lines.push(JSON.stringify({ user_id: record.user_id, review }));
}

writeFileSync(FILES.reviews, lines.join('\n') + '\n');

// community summary (read by the /review page) and the cuts used, for the record
const itemCounts = new Map<number, number>();
const shopTime = new Map<string, number>();
let totalBuys = 0;
let totalValue = 0;
for (const { record, review } of users) {
  totalValue += review.totalBoughtValue;
  for (const [id] of record.buys) {
    if (!lookup.items[id]) continue;
    totalBuys++;
    itemCounts.set(id, (itemCounts.get(id) ?? 0) + 1);
  }
  for (const [shop, ms] of Object.entries(record.shopMs))
    shopTime.set(shop, (shopTime.get(shop) ?? 0) + ms);
}
const [topItemId, topItemCount] = [...itemCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
const [topShop, topShopMs] = [...shopTime.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];

const community = {
  year: YEAR,
  periodStart: PERIOD_START,
  periodEnd: PERIOD_END,
  builtAt: new Date().toISOString(),
  communitySize: users.length,
  /** Users with sessions but no buys: no Restock chapter. */
  withoutBuys: records.length - users.length,
  sessionQuartiles: sessionCuts,
  typeCounts,
  totalBuys,
  totalBoughtValue: totalValue,
  mostBought: topItemId
    ? { item: toItem(topItemId, priceAt(topItemId, END_MS)), count: topItemCount }
    : null,
  busiestShop: topShop ? { id: Number(topShop), hours: round(topShopMs / 3_600_000) } : null,
};
writeFileSync(FILES.community, JSON.stringify(community, null, 2));

log(
  `${users.length} reviews (${records.length - users.length} without buys left out), session quartiles ${sessionCuts.join('/')}`
);
log(
  RESTOCKER_TYPES.map(
    (type) => `${type} ${Math.round(((typeCounts[type] ?? 0) / users.length) * 100)}%`
  ).join(' | ')
);
