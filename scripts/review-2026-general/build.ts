/* eslint-disable no-console */
/**
 * Review 2026, chapter 1 ("Neopia in 2026"): recomputes every number of the general chapter from
 * the database, read-only, and writes app/[locale]/review/general-2026.json, which the page reads.
 *
 *   yarn tsx scripts/review-2026-general/build.ts [--until=2026-12-06] [--umami=file.json] [--out=file.json]
 *
 * --until   last NST day of data (inclusive), the final cutoff by default
 * --umami   page views and searches come from Umami, not from the database:
 *           { "searches": 1339883, "pages": [...] }
 *           `searches` is the count of the omni-search event; `pages` is the response of
 *           GET /api/websites/{id}/metrics/expanded?type=path&search=/item/&limit=5000
 *           &startAt=<VIEWS_SINCE>&endAt=<cutoff>, rows of { name, pageviews, visitors, visits }.
 *           The most viewed items are ranked by pageviews (the plain /metrics endpoint counts
 *           visitors). That endpoint sorts by visitors, so keep the limit high: a page with many
 *           views and few visitors could fall past it. The views are only printed, the JSON keeps
 *           the order. Without --umami, the JSON values are kept
 * --out     writes somewhere else, e.g. to compare a test run with the current JSON
 *
 * The editorial picks (examples, type symbols, trivia display order) are listed in EDITORIAL below: the
 * script recomputes their numbers and prints the top candidates, so a person can check the picks
 * still hold before the JSON is committed.
 */
import 'dotenv/config';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TZDate } from '@date-fns/tz';
import { PrismaClient } from '@prisma/generated/client';
import { createPrismaAdapter } from '@utils/mariadbAdapter';
import type {
  GeneralReviewData,
  InflationCategory,
  RankedItem,
  TriviaOption,
} from '@components/Hubs/RestockReview/generalData';
import type { ReviewItem } from '@components/Hubs/RestockReview/mockData';

const YEAR = 2026;
const NST_TZ = 'America/Los_Angeles';
const FINAL_CUTOFF = '2026-12-06';
const VIEWS_SINCE = '2026-03-09';
const DAY_MS = 86_400_000;

const getArg = (name: string) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

const UNTIL = getArg('until') ?? FINAL_CUTOFF;
const DEFAULT_OUT = resolve(__dirname, '../../app/[locale]/review/general-2026.json');
const OUT = resolve(getArg('out') ?? DEFAULT_OUT);
const UMAMI = getArg('umami');

const nstMs = (iso: string, addDays = 0) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new TZDate(y, m - 1, d + addDays, NST_TZ).getTime();
};

const START = new Date(nstMs(`${YEAR}-01-01`));
/** Exclusive end: the day after the cutoff, 00:00 NST. */
const END = new Date(nstMs(UNTIL, 1));
/** Price window: from December of the year before (the "start of the year" prices) to the end. */
const PRICES_FROM = new Date(nstMs(`${YEAR - 1}-12-01`));

/** Official checklists of the inflation slide (NP items only). */
const INFLATION_LISTS: Record<InflationCategory, { ids?: number[]; tag?: string }> = {
  books: { ids: [664] },
  booktastic: { ids: [663] },
  gourmet: { ids: [72] },
  stamps: { tag: 'Stamps' },
  questlog: { tag: 'Quest Log' },
};
const STAMP_ALBUM_LIST = 9882;
/** Neopets update that gave more prizes for reading. */
const BOOK_RUSH_DATE = '2026-11-02';
const BOOK_RUSH_MULTIPLIER = 5;
/** The book rush counts the prices this many days after the update (inclusive, NST). */
const BOOK_RUSH_DAYS = 15;
/** "New" items follow the item page "first seen" rule. */
const NEW_ITEM_MIN_ID = 85020;
const RANKING_SIZE = 5;
const AUCTION_CAP = 2_147_483_647;

/** Items picked by hand; `image` (file name) only disambiguates items with the same name. */
type ItemRef = { name: string; image?: string };

const EDITORIAL = {
  /** Display order of the trivia options (computed, the biggest first); the answer isn't first. */
  triviaRiseOrder: [2, 0, 3, 1],
  triviaDropOrder: [1, 3, 0, 2],
  questLogExamples: [
    { name: 'Zafara Double Agent' },
    { name: 'Toothbrush Sword' },
    { name: 'Small Fyora Spring Gift Boxes' },
  ],
  /** The item stamps on the opening slide of the chapter, in slide order. */
  introItems: [
    { name: 'Cool Negg' },
    { name: 'Hungry Fungus' },
    { name: '26th Anniversary Kougra Black Friday Gift Box Mystery Capsule' },
    { name: 'ARGH!!!! DONNA STAMP' },
    { name: 'Elon Hughlis Autobiography: The Awesomeness of Me!' },
  ],
  bookRushExamples: [
    { name: 'Elon Hughlis Autobiography: The Awesomeness of Me!' },
    { name: 'Brain Tree Encyclopedia' },
    { name: 'Stardust Harvesting Guide' },
  ],
  speculator: { name: 'Love Bomb' },
  collector: { name: 'Oscar Stamp' },
  fashionista: { name: 'Styling Studio Supplies' },
  oldschool: { name: 'Sunset Journal' },
} satisfies Record<string, ItemRef | ItemRef[] | number[]>;

// no query may run past 60s on the real database: it fails instead of loading the server
const prisma = new PrismaClient({
  adapter: createPrismaAdapter(process.env.DATABASE_URL || '', { statementTimeout: 60 }),
});

const log = (...args: unknown[]) =>
  console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...args);

const num = (value: unknown) => Number(value ?? 0);

const query = async <T>(sql: string, ...params: unknown[]) => {
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql, ...params);
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        typeof value === 'bigint' ? Number(value) : value,
      ])
    )
  ) as T[];
};

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

const pctChange = (start: number, end: number) => (end / start - 1) * 100;

// ---------------------------------------------------------------------------------------------
// items and prices

type ItemRow = { internal_id: number; name: string; image: string | null; isNC: number };

const itemCache = new Map<number, ItemRow>();

const loadItems = async (ids: number[]) => {
  const missing = [...new Set(ids)].filter((id) => !itemCache.has(id));
  for (let i = 0; i < missing.length; i += 1000) {
    const chunk = missing.slice(i, i + 1000);
    const rows = await query<ItemRow>(
      `SELECT internal_id, name, image, isNC FROM Items WHERE internal_id IN (${chunk.map(() => '?').join(',')})`,
      ...chunk
    );
    rows.forEach((row) => itemCache.set(row.internal_id, row));
  }
};

const toItem = (iid: number): ReviewItem => {
  const row = itemCache.get(iid);
  if (!row) throw new Error(`item ${iid} not loaded`);
  return { name: row.name, image: row.image ?? '', price: 0 };
};

const resolveRef = async (ref: ItemRef) => {
  const rows = await query<ItemRow>(
    `SELECT internal_id, name, image, isNC FROM Items WHERE name = ? AND canonical_id IS NULL`,
    ref.name
  );
  const matches = ref.image ? rows.filter((row) => row.image?.endsWith(ref.image!)) : rows;
  if (matches.length !== 1)
    throw new Error(`"${ref.name}": ${matches.length} items match, add the image file name`);
  itemCache.set(matches[0].internal_id, matches[0]);
  return matches[0].internal_id;
};

/** Confirmed prices from PRICES_FROM to END, oldest first, by item. */
const prices = new Map<number, [number, number][]>();
/** Last confirmed price before PRICES_FROM, for items that need it. */
const pricesBefore = new Map<number, number>();

const loadPrices = async () => {
  const rows = await query<{ item_iid: number; price: unknown; addedAt: Date }>(
    `SELECT item_iid, price, addedAt FROM ItemPrices
     WHERE manual_check IS NULL AND addedAt >= ? AND addedAt < ? AND item_iid IS NOT NULL
     ORDER BY item_iid, addedAt`,
    PRICES_FROM,
    END
  );
  for (const row of rows) {
    const list = prices.get(row.item_iid) ?? [];
    list.push([row.addedAt.getTime(), num(row.price)]);
    prices.set(row.item_iid, list);
  }
  log(
    `prices: ${rows.length} confirmed rows of ${prices.size} items since ${PRICES_FROM.toISOString()}`
  );
};

const loadPricesBefore = async (ids: number[]) => {
  const missing = [...new Set(ids)].filter((id) => !pricesBefore.has(id));
  for (let i = 0; i < missing.length; i += 500) {
    const chunk = missing.slice(i, i + 500);
    const rows = await query<{ item_iid: number; price: unknown }>(
      `SELECT p.item_iid, p.price FROM ItemPrices p
       JOIN (SELECT item_iid, MAX(addedAt) a FROM ItemPrices
             WHERE manual_check IS NULL AND addedAt < ? AND item_iid IN (${chunk.map(() => '?').join(',')})
             GROUP BY item_iid) last
         ON last.item_iid = p.item_iid AND last.a = p.addedAt
       WHERE p.manual_check IS NULL`,
      PRICES_FROM,
      ...chunk
    );
    rows.forEach((row) => pricesBefore.set(row.item_iid, num(row.price)));
  }
};

/** Last confirmed price at or before `ms` (needs loadPricesBefore for items older than the window). */
const priceAt = (iid: number, ms: number) => {
  const list = prices.get(iid) ?? [];
  let found: number | null = null;
  for (const [at, price] of list) {
    if (at > ms) break;
    found = price;
  }
  return found ?? pricesBefore.get(iid) ?? null;
};

const pricesBetween = (iid: number, from: number, to: number) =>
  (prices.get(iid) ?? []).filter(([at]) => at >= from && at < to).map(([, price]) => price);

const medianBetween = (iid: number, from: number, to: number) =>
  median(pricesBetween(iid, from, to));

// ---------------------------------------------------------------------------------------------
// sections

const getTotals = async () => {
  const [priceUpdates] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM ItemPrices WHERE addedAt >= ? AND addedAt < ?`,
    START,
    END
  );
  const [auctionsSeen] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM RestockAuctionHistory WHERE type = 'auction' AND addedAt >= ? AND addedAt < ?`,
    START,
    END
  );
  const [trades] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM Trades WHERE addedAt >= ? AND addedAt < ?`,
    START,
    END
  );
  const [openings] = await query<{ n: number }>(
    `SELECT COUNT(DISTINCT opening_id) n FROM OpenableItems WHERE addedAt >= ? AND addedAt < ?`,
    START,
    END
  );
  // lists made by people: no official lists
  const [listItems] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM ListItems li JOIN UserList l ON l.internal_id = li.list_id
     WHERE l.official = 0 AND li.addedAt >= ? AND li.addedAt < ?`,
    START,
    END
  );
  const [lists] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM UserList WHERE official = 0 AND createdAt >= ? AND createdAt < ?`,
    START,
    END
  );
  const [newAccounts] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM User WHERE createdAt >= ? AND createdAt < ?`,
    START,
    END
  );

  return {
    priceUpdates: priceUpdates.n,
    auctionsSeen: auctionsSeen.n,
    trades: trades.n,
    openings: openings.n,
    listItems: listItems.n,
    lists: lists.n,
    newAccounts: newAccounts.n,
  };
};

const ranked = async (rows: { iid: number; value: number; count?: number }[]) => {
  await loadItems(rows.map((row) => row.iid));
  return rows.map((row): RankedItem => ({
    item: toItem(row.iid),
    value: row.value,
    ...(row.count != null ? { count: row.count } : {}),
  }));
};

/** Most reported openables: distinct openings per parent item. */
const getOpenables = async () =>
  ranked(
    await query<{ iid: number; value: number }>(
      `SELECT parent_iid iid, COUNT(DISTINCT opening_id) value FROM OpenableItems
       WHERE parent_iid IS NOT NULL AND addedAt >= ? AND addedAt < ?
       GROUP BY parent_iid ORDER BY value DESC LIMIT 5`,
      START,
      END
    )
  );

/** Most traded NC items: reported NC trades with the item on either side. */
const getNcTraded = async () =>
  ranked(
    await query<{ iid: number; value: number }>(
      `SELECT ti.item_iid iid, COUNT(DISTINCT t.trade_id) value
       FROM NCTrade t JOIN NCTradeItems ti ON ti.trade_id = t.trade_id
       WHERE ti.item_iid IS NOT NULL AND t.addedAt >= ? AND t.addedAt < ?
       GROUP BY ti.item_iid ORDER BY value DESC LIMIT 5`,
      START,
      END
    )
  );

/**
 * Sold auctions: with a buyer (not "nobody") and closed or under 30 minutes left. The price is
 * the last bid itemdb saw, a floor for the ones still running.
 */
const SOLD_AUCTION = `type = 'auction' AND addedAt >= ? AND addedAt < ?
  AND otherInfo NOT LIKE '%nobody%' AND (otherInfo LIKE '%Closed%' OR otherInfo LIKE '%< 30 min%')`;

/**
 * One pass per NST month: otherInfo isn't in any index, so every auction row of the range is read,
 * and the whole year in one query goes past the 60s limit (a month takes about 6s).
 */
const monthRanges = () => {
  const ranges: [Date, Date][] = [];
  let from = START.getTime();
  for (let month = 2; from < END.getTime(); month++) {
    const next = nstMs(
      `${month > 12 ? YEAR + 1 : YEAR}-${String(((month - 1) % 12) + 1).padStart(2, '0')}-01`
    );
    const to = Math.min(next, END.getTime());
    ranges.push([new Date(from), new Date(to)]);
    from = to;
  }
  return ranges;
};

const getAuctions = async () => {
  const byItem = new Map<
    number,
    { count: number; np: number; capped: number; firstCapped: number }
  >();

  for (const [from, to] of monthRanges()) {
    const rows = await query<{
      iid: number;
      count: number;
      np: unknown;
      capped: unknown;
      firstCapped: Date | null;
    }>(
      `SELECT item_iid iid, COUNT(*) count, SUM(price) np, SUM(price >= ${AUCTION_CAP}) capped,
         MIN(CASE WHEN price >= ${AUCTION_CAP} THEN addedAt END) firstCapped
       FROM RestockAuctionHistory WHERE ${SOLD_AUCTION}
       GROUP BY item_iid`,
      from,
      to
    );
    for (const row of rows) {
      const item = byItem.get(row.iid) ?? { count: 0, np: 0, capped: 0, firstCapped: Infinity };
      item.count += row.count;
      item.np += num(row.np);
      item.capped += num(row.capped);
      if (row.firstCapped) item.firstCapped = Math.min(item.firstCapped, row.firstCapped.getTime());
      byItem.set(row.iid, item);
    }
    log(`auctions: ${from.toISOString().slice(0, 10)}, ${rows.length} items`);
  }

  const items = [...byItem.entries()].map(([iid, item]) => ({ iid, ...item }));
  const top = [...items].sort((a, b) => b.np - a.np).slice(0, 3);
  // in the order they first hit the cap
  const capped = items
    .filter((item) => item.capped > 0)
    .sort((a, b) => a.firstCapped - b.firstCapped);
  await loadItems(capped.map((item) => item.iid));

  const result = {
    sold: items.reduce((sum, item) => sum + item.count, 0),
    np: items.reduce((sum, item) => sum + item.np, 0),
    items: items.length,
    top: await ranked(top.map((item) => ({ iid: item.iid, value: item.np, count: item.count }))),
    cappedCount: capped.reduce((sum, item) => sum + item.capped, 0),
    capped: capped.map((item) => toItem(item.iid)),
  };
  log(
    `auctions: ${result.sold} sold, ${result.np} NP, ${result.items} items, ${result.cappedCount} capped`,
    `(${result.capped.map((item) => item.name).join(', ')}); top:`,
    result.top.map((row) => `${row.item.name} ${row.value} (${row.count})`).join(' | ')
  );
  return result;
};

const listItemIds = async ({ ids, tag }: { ids?: number[]; tag?: string }) => {
  const rows = ids
    ? await query<{ iid: number }>(
        `SELECT DISTINCT li.item_iid iid FROM ListItems li JOIN Items i ON i.internal_id = li.item_iid
         WHERE i.isNC = 0 AND li.list_id IN (${ids.map(() => '?').join(',')})`,
        ...ids
      )
    : await query<{ iid: number }>(
        `SELECT DISTINCT li.item_iid iid FROM ListItems li
         JOIN UserList l ON l.internal_id = li.list_id JOIN Items i ON i.internal_id = li.item_iid
         WHERE l.official = 1 AND FIND_IN_SET(?, l.official_tag) AND i.isNC = 0`,
        tag
      );
  return rows.map((row) => row.iid);
};

/** Geometric mean of the price ratios as a % change, dropping `trim` of each end first. */
const geoMeanChange = (rows: { start: number; end: number }[], trim = 0) => {
  if (!rows.length) return null;
  const logs = rows.map((row) => Math.log(row.end / row.start)).sort((a, b) => a - b);
  const cut = Math.floor(logs.length * trim);
  const kept = logs.slice(cut, logs.length - cut);
  return (Math.exp(kept.reduce((sum, value) => sum + value, 0) / kept.length) - 1) * 100;
};

/**
 * Price change of the checklist items worth at least 1,000 NP at the start (typical) and at least
 * 1M NP (expensive): the first price of the year (Jan-Mar) against the last one (Oct to the
 * cutoff). Items without a price in one of the two windows are left out. The slide shows the
 * median of the item changes, so every item weighs the same, whatever its price; the log also
 * prints other ways to sum them up, to compare.
 */
const getInflation = async () => {
  const firstFrom = START.getTime();
  const firstTo = nstMs(`${YEAR}-04-01`);
  const lastFrom = nstMs(`${YEAR}-10-01`);
  const result: GeneralReviewData['inflation'] = [];

  for (const [category, source] of Object.entries(INFLATION_LISTS) as [
    InflationCategory,
    (typeof INFLATION_LISTS)[InflationCategory],
  ][]) {
    const ids = await listItemIds(source);
    const rows = ids
      .map((iid) => {
        const start = pricesBetween(iid, firstFrom, firstTo)[0];
        const end = pricesBetween(iid, lastFrom, END.getTime()).at(-1);
        return start && end ? { start, end, change: pctChange(start, end) } : null;
      })
      .filter((row) => row !== null);

    const summary = (min: number) => {
      const group = rows.filter((row) => row.start >= min);
      const sumStart = group.reduce((sum, row) => sum + row.start, 0);
      const sumEnd = group.reduce((sum, row) => sum + row.end, 0);
      return {
        n: group.length,
        median: median(group.map((row) => row.change)),
        geoMean: geoMeanChange(group),
        geoMeanTrim10: geoMeanChange(group, 0.1),
        mean: group.length ? group.reduce((sum, row) => sum + row.change, 0) / group.length : null,
        byValue: sumStart ? pctChange(sumStart, sumEnd) : null,
      };
    };
    const typical = summary(1000);
    const expensive = summary(1_000_000);
    const show = (row: ReturnType<typeof summary>) =>
      `n=${row.n} median ${row.median?.toFixed(1)} | geoMean ${row.geoMean?.toFixed(1)} | ` +
      `geoMean trim10% ${row.geoMeanTrim10?.toFixed(1)} | mean ${row.mean?.toFixed(1)} | ` +
      `by value ${row.byValue?.toFixed(1)}`;
    log(`inflation ${category}: ${ids.length} items, ${rows.length} with both prices`);
    log(`  typical   ${show(typical)}`);
    log(`  expensive ${show(expensive)}`);
    result.push({
      category,
      typical: round1(typical.median ?? 0),
      expensive: round1(expensive.median ?? 0),
    });
  }

  return result;
};

/** "All Collectibles": the price on Jan 1 (last before the year) against the price at the cutoff. */
const getStampAlbum = async () => {
  const ids = (
    await query<{ iid: number }>(
      `SELECT item_iid iid FROM ListItems WHERE list_id = ?`,
      STAMP_ALBUM_LIST
    )
  ).map((row) => row.iid);
  await loadPricesBefore(ids);

  let start = 0;
  let end = 0;
  let priced = 0;
  const unpricedIds: number[] = [];
  for (const iid of ids) {
    const first = priceAt(iid, START.getTime() - 1);
    const last = priceAt(iid, END.getTime() - 1);
    if (first && last) {
      priced++;
      start += first;
      end += last;
    }
    if (!last && !(prices.get(iid)?.length || pricesBefore.has(iid))) unpricedIds.push(iid);
  }

  // the unpriced item with the highest sold auction, to show that "no price" isn't "worthless"
  const auctions = unpricedIds.length
    ? await query<{ iid: number; price: number }>(
        `SELECT item_iid iid, MAX(price) price FROM RestockAuctionHistory
         WHERE type = 'auction' AND item_iid IN (${unpricedIds.map(() => '?').join(',')})
         GROUP BY item_iid ORDER BY price DESC LIMIT 1`,
        ...unpricedIds
      )
    : [];
  if (!auctions.length) throw new Error('stamp album: no unpriced item with an auction');
  await loadItems([auctions[0].iid]);

  return {
    items: ids.length,
    priced,
    unpriced: unpricedIds.length,
    unpricedExample: toItem(auctions[0].iid),
    unpricedExampleAuction: auctions[0].price,
    start,
    end,
  };
};

/**
 * Quest log pools of the year that ended by the cutoff: median price of the last 3 weeks of the
 * pool against the month before it started.
 */
const getQuestLog = async () => {
  const pools = await query<{ id: number; seriesStart: Date; seriesEnd: Date }>(
    `SELECT internal_id id, seriesStart, seriesEnd FROM UserList
     WHERE official = 1 AND FIND_IN_SET('Quest Log', official_tag) AND name LIKE '%Pool%'
       AND seriesStart >= ? AND seriesEnd IS NOT NULL AND seriesEnd < ?`,
    START,
    END
  );
  const periods = new Set(pools.map((pool) => pool.seriesStart.getTime()));
  const entries: { iid: number; start: number; end: number; change: number }[] = [];

  for (const pool of pools) {
    const items = await query<{ iid: number }>(
      `SELECT item_iid iid FROM ListItems WHERE list_id = ?`,
      pool.id
    );
    const from = pool.seriesStart.getTime();
    const to = pool.seriesEnd.getTime();
    for (const { iid } of items) {
      const start = medianBetween(iid, from - 30 * DAY_MS, from);
      const end = medianBetween(iid, to - 21 * DAY_MS, to);
      if (start && end) entries.push({ iid, start, end, change: pctChange(start, end) });
    }
  }

  const examples = await Promise.all(
    EDITORIAL.questLogExamples.map(async (ref) => {
      const iid = await resolveRef(ref);
      const entry = entries.find((row) => row.iid === iid);
      if (!entry) throw new Error(`quest log example "${ref.name}" isn't in a finished pool`);
      return { item: toItem(iid), start: entry.start, end: entry.end };
    })
  );
  const biggest = [...entries].sort((a, b) => b.start - a.start).slice(0, 5);
  await loadItems(biggest.map((row) => row.iid));
  log(
    'quest log, most expensive entries:',
    biggest.map((row) => `${toItem(row.iid).name} ${row.start} -> ${row.end}`).join(' | ')
  );

  return {
    medianChange: round1(median(entries.map((row) => row.change)) ?? 0),
    entries: entries.length,
    pools: periods.size,
    notDropped: entries.filter((row) => row.change >= 0).length,
    examples,
  };
};

/** Books worth more than 5x their October median at the end of the BOOK_RUSH_DAYS day. */
const getBookRush = async () => {
  const books = (
    await query<{ iid: number }>(
      `SELECT internal_id iid FROM Items WHERE canRead = 'true' AND isNC = 0`
    )
  ).map((row) => row.iid);
  const octStart = nstMs(`${YEAR}-10-01`);
  const octEnd = nstMs(`${YEAR}-11-01`);
  const countedAt = nstMs(BOOK_RUSH_DATE, BOOK_RUSH_DAYS + 1) - 1;
  const rushed = books.filter((iid) => {
    const before = medianBetween(iid, octStart, octEnd);
    const now = priceAt(iid, countedAt);
    return before && now && now > before * BOOK_RUSH_MULTIPLIER;
  });

  const examples = await Promise.all(
    EDITORIAL.bookRushExamples.map(async (ref) => {
      const iid = await resolveRef(ref);
      return {
        item: toItem(iid),
        start: medianBetween(iid, octStart, octEnd) ?? 0,
        end: priceAt(iid, countedAt) ?? 0,
      };
    })
  );

  return {
    updateDate: BOOK_RUSH_DATE,
    days: BOOK_RUSH_DAYS,
    books: rushed.length,
    examples,
    collection: await getBookCollectionSeries(),
  };
};

/** Book Award books grouped by their price on the first day of the chart. */
const BOOK_CHART_FROM = `${YEAR}-10-01`;
const BOOK_CHART_GROUPS = { under100k: 100_000, under1m: 1_000_000 } as const;

/**
 * Cost of buying every Book Award book that cost under 100k (and under 1M) on Oct 1: the sum of
 * each book's last price, day by day from Oct 1 to the cutoff. The full checklist hides the rush:
 * the few books worth billions keep its total flat.
 */
const getBookCollectionSeries = async (): Promise<GeneralReviewData['bookRush']['collection']> => {
  const ids = await listItemIds(INFLATION_LISTS.books);
  await loadPricesBefore(ids);
  const fromMs = nstMs(BOOK_CHART_FROM);
  const groups = Object.fromEntries(
    Object.entries(BOOK_CHART_GROUPS).map(([key, max]) => [
      key,
      ids.filter((iid) => {
        const price = priceAt(iid, fromMs);
        return price !== null && price < max;
      }),
    ])
  ) as Record<keyof typeof BOOK_CHART_GROUPS, number[]>;
  const sumAt = (group: number[], ms: number) =>
    group.reduce((sum, iid) => sum + (priceAt(iid, ms) ?? 0), 0);

  const points: GeneralReviewData['bookRush']['collection']['points'] = [];
  for (let day = 0; ; day++) {
    const dayEnd = nstMs(BOOK_CHART_FROM, day + 1);
    if (dayEnd > END.getTime()) break;
    const date = new TZDate(dayEnd - 1, NST_TZ).toISOString().slice(0, 10);
    points.push({
      date,
      under100k: sumAt(groups.under100k, dayEnd - 1),
      under1m: sumAt(groups.under1m, dayEnd - 1),
    });
  }
  const peak = (key: keyof typeof BOOK_CHART_GROUPS) =>
    points.reduce((best, point) => (point[key] > best[key] ? point : best), points[0]);
  log(
    `book collection: ${groups.under100k.length} books under 100k, ${groups.under1m.length} under 1M;`,
    `under 100k ${points[0].under100k} -> peak ${peak('under100k').under100k} on ${peak('under100k').date} -> ${points.at(-1)!.under100k};`,
    `under 1M ${points[0].under1m} -> peak ${peak('under1m').under1m} on ${peak('under1m').date} -> ${points.at(-1)!.under1m}`
  );
  return { books: { under100k: groups.under100k.length, under1m: groups.under1m.length }, points };
};

/**
 * Buyable/unbuyable border: items under 1M NP are buyables. An item crossed it when its first
 * price of the year (Jan-Mar) and its last one (Oct to the cutoff) sit on different sides of the
 * 950k-1.1M zone, which is ignored because prices near 1M go back and forth across it.
 */
const FRONTIER_LOW = 950_000;
const FRONTIER_HIGH = 1_100_000;
const FRONTIER_EXAMPLES = 2;

const getFrontier = async (): Promise<GeneralReviewData['frontier']> => {
  const np = new Set(
    (await query<{ iid: number }>(`SELECT internal_id iid FROM Items WHERE isNC = 0`)).map(
      (row) => row.iid
    )
  );
  const firstTo = nstMs(`${YEAR}-04-01`);
  const lastFrom = nstMs(`${YEAR}-10-01`);
  const rows = [...prices.keys()]
    .filter((iid) => np.has(iid))
    .map((iid) => {
      const start = pricesBetween(iid, START.getTime(), firstTo)[0];
      const end = pricesBetween(iid, lastFrom, END.getTime()).at(-1);
      const updates = pricesBetween(iid, START.getTime(), END.getTime()).length;
      return start && end ? { iid, start, end, updates } : null;
    })
    .filter((row) => row !== null);

  const toUnbuyable = rows
    .filter((row) => row.start < FRONTIER_LOW && row.end >= FRONTIER_HIGH)
    .sort((a, b) => b.end / b.start - a.end / a.start);
  const toBuyable = rows
    .filter((row) => row.start >= FRONTIER_HIGH && row.end < FRONTIER_LOW)
    .sort((a, b) => a.end / a.start - b.end / b.start);

  // examples need a few updates in the year, so a lone placeholder price can't be one
  const pick = (list: typeof rows) =>
    list.filter((row) => row.updates >= MIN_TRIVIA_UPDATES).slice(0, 8);
  const candidates = [...pick(toUnbuyable), ...pick(toBuyable)];
  await loadItems(candidates.map((row) => row.iid));
  const show = (list: typeof rows) =>
    pick(list)
      .map((row) => `${toItem(row.iid).name} ${row.start} -> ${row.end} (${row.updates} updates)`)
      .join(' | ');
  log(
    `frontier: ${rows.length} NP items with both prices; ${toUnbuyable.length} became unbuyable, ${toBuyable.length} became buyable`
  );
  log(`frontier, became unbuyable (the first ${FRONTIER_EXAMPLES} are shown):`, show(toUnbuyable));
  log(`frontier, became buyable (the first ${FRONTIER_EXAMPLES} are shown):`, show(toBuyable));

  const examples = (list: typeof rows) =>
    pick(list)
      .slice(0, FRONTIER_EXAMPLES)
      .map((row) => ({ item: toItem(row.iid), start: row.start, end: row.end }));
  return {
    low: FRONTIER_LOW,
    high: FRONTIER_HIGH,
    items: rows.length,
    toUnbuyable: toUnbuyable.length,
    toBuyable: toBuyable.length,
    unbuyableExamples: examples(toUnbuyable),
    buyableExamples: examples(toBuyable),
  };
};

/**
 * Trivia: the highest of the first 3 prices of Dec-Jan against the lowest of the last 3 from
 * September (the other way around for drops), with at least 5 price updates in the year.
 */
const MIN_TRIVIA_UPDATES = 5;

const triviaValues = (iid: number, kind: 'rise' | 'drop') => {
  const yearCount = pricesBetween(iid, START.getTime(), END.getTime()).length;
  const first = pricesBetween(iid, PRICES_FROM.getTime(), nstMs(`${YEAR}-02-01`)).slice(0, 3);
  const last = pricesBetween(iid, nstMs(`${YEAR}-09-01`), END.getTime()).slice(-3);
  if (yearCount < MIN_TRIVIA_UPDATES || !first.length || !last.length) return null;
  return kind === 'rise'
    ? { start: Math.max(...first), end: Math.min(...last), updates: yearCount }
    : { start: Math.min(...first), end: Math.max(...last), updates: yearCount };
};

/** The options are the items that gained (or lost) the most NP in the year, the biggest first. */
const TRIVIA_OPTIONS = 4;

const getTrivia = async (): Promise<GeneralReviewData['trivia']> => {
  const build = async (kind: 'rise' | 'drop', order: number[]) => {
    const candidates = [...prices.keys()]
      .map((iid) => ({ iid, values: triviaValues(iid, kind) }))
      .filter((row) => row.values !== null)
      .map((row) => ({ ...row, delta: row.values!.end - row.values!.start }))
      .sort((a, b) => (kind === 'rise' ? b.delta - a.delta : a.delta - b.delta))
      .slice(0, TRIVIA_OPTIONS + 4);
    await loadItems(candidates.map((row) => row.iid));
    log(
      `trivia ${kind}, top by NP (the first ${TRIVIA_OPTIONS} are the options):`,
      candidates
        .map(
          (row) =>
            `${toItem(row.iid).name} ${row.values!.start} -> ${row.values!.end} ` +
            `(${round1(pctChange(row.values!.start, row.values!.end))}%, ${row.values!.updates} updates)`
        )
        .join(' | ')
    );

    const options: TriviaOption[] = candidates.slice(0, TRIVIA_OPTIONS).map((row) => ({
      item: toItem(row.iid),
      start: row.values!.start,
      end: row.values!.end,
    }));
    return { id: kind, options, order };
  };

  return {
    rise: await build('rise', EDITORIAL.triviaRiseOrder),
    drop: await build('drop', EDITORIAL.triviaDropOrder),
  };
};

/**
 * New items of the year (item page "first seen" rule) and the facts on each type's result. NC
 * wearables leave the Pet Styles out (they are counted apart); "no trade" is the item status.
 */
const NEW = `i.item_id >= ${NEW_ITEM_MIN_ID} AND i.type <> 'pb' AND i.addedAt >= ? AND i.addedAt < ?`;

const getNeopianTypes = async (): Promise<GeneralReviewData['neopianTypes']> => {
  const [counts] = await query<{
    nc: number;
    wearables: number;
    petStyles: number;
    np: number;
    r101: number;
    noTrade: number;
  }>(
    `SELECT SUM(i.type = 'nc') nc,
       SUM(i.type = 'nc' AND i.isWearable = 1 AND s.internal_id IS NULL) wearables,
       SUM(i.type = 'nc' AND s.internal_id IS NOT NULL) petStyles,
       SUM(i.type = 'np') np,
       SUM(i.type = 'np' AND i.rarity = 101) r101,
       SUM(i.type = 'np' AND i.status = 'no trade') noTrade
     FROM Items i LEFT JOIN PetStyle s ON s.item_iid = i.internal_id
     WHERE ${NEW}`,
    START,
    END
  );
  const [albumItems] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM ListItems li JOIN Items i ON i.internal_id = li.item_iid
     WHERE li.list_id = ? AND ${NEW}`,
    STAMP_ALBUM_LIST,
    START,
    END
  );

  const speculator = await resolveRef(EDITORIAL.speculator);
  const [seen] = await query<{ n: number }>(
    `SELECT COUNT(*) n FROM RestockAuctionHistory
     WHERE item_iid = ? AND type = 'restock' AND addedAt >= ? AND addedAt < ?`,
    speculator,
    START,
    END
  );
  await loadPricesBefore([speculator]);

  return {
    speculator: {
      item: toItem(speculator),
      price: priceAt(speculator, END.getTime() - 1) ?? 0,
      seen: seen.n,
    },
    collector: { item: toItem(await resolveRef(EDITORIAL.collector)), albumItems: albumItems.n },
    fashionista: {
      item: toItem(await resolveRef(EDITORIAL.fashionista)),
      nc: num(counts.nc),
      wearables: num(counts.wearables),
      petStyles: num(counts.petStyles),
    },
    oldschool: {
      item: toItem(await resolveRef(EDITORIAL.oldschool)),
      np: num(counts.np),
      r101: num(counts.r101),
      noTrade: num(counts.noTrade),
    },
  };
};

/** Umami numbers: from --umami, or the ones already in the JSON. */
const getUmami = async (previous: GeneralReviewData | null) => {
  if (!UMAMI) {
    if (!previous) throw new Error('no --umami file and no previous JSON to keep the views from');
    log('umami: no --umami file, keeping the searches and the view rankings of the JSON');
    return {
      searches: previous.totals.searches,
      mostViewed: previous.mostViewed,
    };
  }

  const data = JSON.parse(readFileSync(UMAMI, 'utf8')) as {
    searches: number;
    pages: { name: string; pageviews: number; visitors: number }[];
  };

  // /item/<slug> and /<locale>/item/<slug> add up; query strings and other paths are left out
  const pageviews = new Map<string, number>();
  for (const page of data.pages) {
    const slug = page.name.match(/^(?:\/[a-z]{2})?\/item\/([^/?#]+)\/?$/)?.[1];
    if (!slug) continue;
    const key = decodeURIComponent(slug);
    pageviews.set(key, (pageviews.get(key) ?? 0) + num(page.pageviews));
  }
  const fewestVisitors = Math.min(...data.pages.map((page) => num(page.visitors)));
  log(
    `umami: ${data.pages.length} paths, ${pageviews.size} items; the cut is at ${fewestVisitors} visitors, check no item past it could rank`
  );

  // more candidates than the ranking needs, since some paths don't match an item
  const itemViews = [...pageviews.entries()]
    .map(([slug, views]) => ({ slug, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, RANKING_SIZE * 10);
  const slugs = itemViews.map((row) => row.slug);
  const rows = await query<ItemRow & { slug: string }>(
    `SELECT i.internal_id, i.name, i.image, i.isNC, i.slug
     FROM Items i WHERE i.slug IN (${slugs.map(() => '?').join(',')})`,
    ...slugs
  );
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  // paths of renamed items or of item ids don't match a slug: listed so a person can check them
  const unknown = slugs.filter((slug) => !bySlug.has(slug));
  if (unknown.length) log(`umami: ${unknown.length} paths without an item:`, unknown.join(', '));
  const viewed = itemViews.flatMap(({ slug, views }) => {
    const row = bySlug.get(slug);
    return row ? [{ row, views }] : [];
  });

  const pick = (list: typeof viewed, label: string) => {
    const top = list.slice(0, RANKING_SIZE);
    if (top.length < RANKING_SIZE)
      throw new Error(`umami: only ${top.length} ${label}, add more paths`);
    log(`umami ${label}:`, top.map(({ row, views }) => `${row.name} (${views})`).join(' | '));
    return top.map(({ row }) => ({ name: row.name, image: row.image ?? '', price: 0 }));
  };

  return {
    searches: data.searches,
    mostViewed: pick(viewed, 'most viewed'),
  };
};

// ---------------------------------------------------------------------------------------------

const main = async () => {
  log(
    `general review ${YEAR}: ${START.toISOString()} to ${END.toISOString()} (until ${UNTIL} NST)`
  );
  const previous = existsSync(DEFAULT_OUT)
    ? (JSON.parse(readFileSync(DEFAULT_OUT, 'utf8')) as GeneralReviewData)
    : null;

  await loadPrices();
  const totals = await getTotals();
  log('totals', totals);
  const umami = await getUmami(previous);

  const data: GeneralReviewData = {
    year: YEAR,
    dataUntil: UNTIL,
    finalCutoff: FINAL_CUTOFF,
    viewsSince: VIEWS_SINCE,
    totals: { ...totals, searches: umami.searches },
    introItems: await Promise.all(
      EDITORIAL.introItems.map(async (ref) => toItem(await resolveRef(ref)))
    ),
    mostViewed: umami.mostViewed,
    openables: await getOpenables(),
    ncTraded: await getNcTraded(),
    auctions: await getAuctions(),
    inflation: await getInflation(),
    frontier: await getFrontier(),
    stampAlbum: await getStampAlbum(),
    questLog: await getQuestLog(),
    bookRush: await getBookRush(),
    trivia: await getTrivia(),
    neopianTypes: await getNeopianTypes(),
  };

  // same key order as the type, so diffs between runs stay readable
  const ordered: GeneralReviewData = {
    year: data.year,
    dataUntil: data.dataUntil,
    finalCutoff: data.finalCutoff,
    viewsSince: data.viewsSince,
    totals: {
      priceUpdates: data.totals.priceUpdates,
      auctionsSeen: data.totals.auctionsSeen,
      trades: data.totals.trades,
      searches: data.totals.searches,
      openings: data.totals.openings,
      listItems: data.totals.listItems,
      lists: data.totals.lists,
      newAccounts: data.totals.newAccounts,
    },
    introItems: data.introItems,
    mostViewed: data.mostViewed,
    openables: data.openables,
    ncTraded: data.ncTraded,
    auctions: data.auctions,
    inflation: data.inflation,
    frontier: data.frontier,
    stampAlbum: data.stampAlbum,
    questLog: data.questLog,
    bookRush: data.bookRush,
    trivia: data.trivia,
    neopianTypes: data.neopianTypes,
  };

  writeFileSync(OUT, JSON.stringify(ordered, null, 2) + '\n');
  log(`written to ${OUT}`);
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
