/* eslint-disable no-console */
import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TZDate } from '@date-fns/tz';
import { PrismaClient } from '@prisma/generated/client';
import { createPrismaAdapter } from '@utils/mariadbAdapter';
import { RESTOCKER_TYPES, RestockerType } from '@components/Hubs/RestockReview/mockData';

/**
 * Restock Review 2026 batch, shared bits. Stages (run from the repo root, in order):
 *   1. yarn tsx scripts/restock-review-2026/extract.ts   reads the sessions (read-only, resumable)
 *   2. yarn tsx scripts/restock-review-2026/lookup.ts    prices, items and usernames (read-only)
 *   3. yarn tsx scripts/restock-review-2026/build.ts     reviews + community data (offline)
 *   4. yarn tsx scripts/restock-review-2026/save.ts      writes RestockWrapped (dry-run unless --apply)
 *
 * RestockSession is a big, slow table: the user list comes from the (user_id, startedAt, shop_id)
 * index only, and sessions are read one user at a time through the user_id index.
 */

export const YEAR = 2026;
export const DATE_TYPE = String(YEAR);
export const NST_TZ = 'America/Los_Angeles';
/** NST days the review covers, inclusive: data that arrived up to Dec 6. */
export const PERIOD_START = '2026-01-01';
export const PERIOD_END = '2026-12-06';
export const START_MS = new TZDate(YEAR, 0, 1, NST_TZ).getTime();
export const END_MS = new TZDate(YEAR, 11, 7, NST_TZ).getTime();

/** Big Hits and Honest Work need at least this many priced buys. */
export const MIN_PRICED_BUYS = 20;
export const BIG_HIT_PROFIT = 100_000;
export const SMALL_PROFIT = 10_000;

const outArg = process.argv.find((arg) => arg.startsWith('--out='));
// generated files stay out of git (local-scripts/ is ignored)
export const OUT_DIR = resolve(
  outArg?.slice(6) ?? resolve(__dirname, '../../local-scripts/restock-review-2026')
);
if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

export const FILES = {
  users: resolve(OUT_DIR, 'users.json'),
  extract: resolve(OUT_DIR, 'extract.jsonl'),
  lookup: resolve(OUT_DIR, 'lookup.json'),
  reviews: resolve(OUT_DIR, 'reviews.jsonl'),
  // the community summary is read by the /review page, so it lives next to it (in OUT_DIR when a
  // test run passes --out)
  community: outArg
    ? resolve(OUT_DIR, 'community.json')
    : resolve(__dirname, '../../app/[locale]/review/restock-community-2026.json'),
};

export const getArg = (name: string) => {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : undefined;
};
export const hasFlag = (name: string) => process.argv.includes(`--${name}`);

export const createPrisma = () =>
  new PrismaClient({
    adapter: createPrismaAdapter(process.env.DATABASE_URL || '', { statementTimeout: false }),
  });

export const log = (message: string) =>
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

export const readJsonl = <T>(file: string): T[] =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as T)
    : [];

const nstDay = new Intl.DateTimeFormat('en-CA', { timeZone: NST_TZ });
/** yyyy-mm-dd of a timestamp in NST. */
export const toNstDate = (ms: number) => nstDay.format(ms);

/**
 * What the extract stage keeps per user: no prices yet, only what the build needs.
 * Buys: [item_id, buy_ts, restock_ts, paid (0 = unknown), shop_id, trusted (1/0)].
 * Lost (clicked and found sold out): [item_id, soldOut_ts, shop_id].
 */
export type ExtractRecord = {
  user_id: string;
  sessions: number;
  refreshes: number;
  /** Active time with overlapping tabs merged. */
  activeMs: number;
  /** Active time per shop, merged per shop. */
  shopMs: Record<string, number>;
  avgSessionMinutes: number;
  /** Same reaction time as the restock dashboard; null without clicks. */
  avgReactionMs: number | null;
  /** NST days with at least one session. */
  activeDays: string[];
  buys: [number, number, number, number, number, 0 | 1][];
  lost: [number, number, number][];
};

export type Lookup = {
  /** By Neopets item_id. */
  items: Record<string, { iid: number; name: string; image: string }>;
  /** Confirmed prices by item_id, oldest first: [addedAt ms, price]. */
  prices: Record<string, [number, number][]>;
  /** Username by user_id. */
  usernames: Record<string, string>;
};

/** Share of the values strictly below `value`, ties counting half (0-100). */
export const percentileOf = (sorted: number[], value: number) => {
  if (sorted.length < 2) return 100;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  const below = lo;
  let equal = 0;
  for (let i = lo; i < sorted.length && sorted[i] === value; i++) equal++;
  return Math.round(((below + (equal - 1) / 2) / (sorted.length - 1)) * 100);
};

/** Highest score wins, ties broken by the order of RESTOCKER_TYPES. */
export const pickType = (scores: Partial<Record<RestockerType, number>>): RestockerType =>
  RESTOCKER_TYPES.reduce((best, type) =>
    (scores[type] ?? -1) > (scores[best] ?? -1) ? type : best
  );
