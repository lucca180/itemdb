/**
 * Restock Review 2026, stage 1 (read-only): reads the 2026 sessions of every user, one user at a
 * time through the user_id index, and appends what the build needs to extract.jsonl. Resumable:
 * users already in the file are skipped.
 *
 *   yarn tsx scripts/restock-review-2026/extract.ts [--limit=N] [--users=id,id] [--delay=ms]
 *     [--refresh-users] [--out=dir]
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { RestockSession } from '@types';
import { TimeInterval, getMergedDuration, getSessionActiveIntervals } from '@utils/restock';
import {
  END_MS,
  ExtractRecord,
  FILES,
  START_MS,
  createPrisma,
  getArg,
  hasFlag,
  log,
  readJsonl,
  toNstDate,
} from './shared';

const prisma = createPrisma();

type RawSession = {
  startedAt: Date;
  endedAt: Date;
  shop_id: number;
  sessionText: string | null;
};

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

// same as removeOutliers in utils/utils.ts, without pulling the whole utils module
const removeOutliers = (values: number[], n: number) => {
  if (values.length < 2) return values;
  const avg = mean(values);
  const sd = Math.sqrt(mean(values.map((x) => (x - avg) ** 2)));
  const kept = values.filter((x) => Math.abs(x - avg) < n * sd);
  return kept.length < 2 ? values : kept;
};

// the extension can save the same session more than once; keep the longest (as calculateStats)
const dedupe = (sessions: RawSession[]) => {
  const map: Record<string, RawSession> = {};
  for (const session of sessions) {
    const key = `${session.startedAt.toJSON()}_${session.shop_id}`;
    if (!map[key] || session.endedAt > map[key].endedAt) map[key] = session;
  }
  return Object.values(map);
};

const parseSession = (text: string) => {
  const parsed = JSON.parse(text) as RestockSession | string;
  return typeof parsed === 'string' ? (JSON.parse(parsed) as RestockSession) : parsed;
};

const getUsers = async () => {
  if (existsSync(FILES.users) && !hasFlag('refresh-users'))
    return JSON.parse(readFileSync(FILES.users, 'utf8')) as { user_id: string; n: number }[];

  // index-only scan: never touches sessionText
  const rows = await prisma.$queryRaw<{ user_id: string; n: bigint }[]>`
    SELECT user_id, count(*) n FROM RestockSession
    WHERE startedAt >= ${new Date(START_MS)} AND startedAt < ${new Date(END_MS)}
    GROUP BY user_id`;
  const users = rows.map((row) => ({ user_id: row.user_id, n: Number(row.n) }));
  writeFileSync(FILES.users, JSON.stringify(users));
  return users;
};

const extractUser = (user_id: string, rows: RawSession[]): ExtractRecord => {
  const all: TimeInterval[] = [];
  const byShop: Record<string, TimeInterval[]> = {};
  const sessionMinutes: number[] = [];
  const reactions: number[] = [];
  const activeDays = new Set<string>();
  const buys: ExtractRecord['buys'] = [];
  const lost: ExtractRecord['lost'] = [];
  let sessions = 0;
  let refreshes = 0;

  for (const raw of dedupe(rows)) {
    if (!raw.sessionText) continue;
    const session = parseSession(raw.sessionText);
    const startedAt = new Date(raw.startedAt).getTime();
    sessions++;
    refreshes += session.refreshes.length;
    activeDays.add(toNstDate(startedAt));

    // only the stretches with refreshes count, gaps over 5 min are idle time
    const intervals = getSessionActiveIntervals(
      startedAt,
      new Date(raw.endedAt).getTime(),
      session.refreshes
    );
    all.push(...intervals);
    (byShop[raw.shop_id] ??= []).push(...intervals);
    const active = intervals.reduce((sum, [start, end]) => sum + end - start, 0);
    if (active > 0) sessionMinutes.push(active / 60000);

    // reaction time, same as calculateStats
    const sessionReactions: number[] = [];
    for (const click of session.clicks) {
      const item = session.items[click.restock_id];
      const time = click.haggle_timestamp || click.soldOut_timestamp;
      if (!item || !time) continue;
      sessionReactions.push(Math.abs(time - item.timestamp));
    }
    if (sessionReactions.length) {
      const avg = mean(removeOutliers(sessionReactions, 1));
      reactions.push(...sessionReactions.filter((x) => x <= avg));
    }

    for (const click of session.clicks) {
      if (!click.item_id) continue;
      let restockItem = session.items[click.restock_id];
      // a click without its restock entry: trust the click time, as calculateStats does
      const trusted = restockItem && !restockItem.notTrust ? 1 : 0;
      if (!restockItem) {
        const timestamp = (click.haggle_timestamp || click.soldOut_timestamp || 0) - 1;
        if (timestamp < 0) continue;
        restockItem = { item_id: click.item_id, timestamp, notTrust: true };
      }

      if (click.buy_timestamp) {
        if (click.buy_timestamp < restockItem.timestamp) continue;
        const paid = Number(click.buy_price ?? restockItem.stock_price ?? 0) || 0;
        buys.push([
          click.item_id,
          click.buy_timestamp,
          restockItem.timestamp,
          paid,
          raw.shop_id,
          trusted,
        ]);
      } else if (click.soldOut_timestamp && click.soldOut_timestamp >= restockItem.timestamp) {
        lost.push([click.item_id, click.soldOut_timestamp, raw.shop_id]);
      }
    }
  }

  const shopMs: Record<string, number> = {};
  for (const [shopId, intervals] of Object.entries(byShop))
    shopMs[shopId] = getMergedDuration(intervals);

  const kept = removeOutliers(reactions, 1);

  return {
    user_id,
    sessions,
    refreshes,
    activeMs: getMergedDuration(all),
    shopMs,
    avgSessionMinutes: sessionMinutes.length ? mean(sessionMinutes) : 0,
    avgReactionMs: kept.length ? mean(kept) : null,
    activeDays: [...activeDays].sort(),
    buys,
    lost,
  };
};

async function main() {
  const users = await getUsers();
  const done = new Set(readJsonl<ExtractRecord>(FILES.extract).map((r) => r.user_id));
  const only = getArg('users')?.split(',');
  const limit = Number(getArg('limit') ?? Infinity);
  const delay = Number(getArg('delay') ?? 100);

  const queue = users
    .filter((u) => !done.has(u.user_id) && (!only || only.includes(u.user_id)))
    .slice(0, limit);

  log(`${users.length} users in 2026, ${done.size} already extracted, ${queue.length} to go`);
  const started = Date.now();

  for (const [i, user] of queue.entries()) {
    const t = Date.now();
    const rows = await prisma.$queryRaw<RawSession[]>`
      SELECT startedAt, endedAt, shop_id, sessionText FROM RestockSession
      WHERE user_id = ${user.user_id}
        AND startedAt >= ${new Date(START_MS)} AND startedAt < ${new Date(END_MS)}`;

    const record = extractUser(user.user_id, rows);
    appendFileSync(FILES.extract, JSON.stringify(record) + '\n');

    log(
      `${i + 1}/${queue.length} ${rows.length} sessions, ${record.buys.length} buys, ${Date.now() - t}ms`
    );
    if (delay) await new Promise((r) => setTimeout(r, delay));
  }

  log(`done in ${Math.round((Date.now() - started) / 1000)}s`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
