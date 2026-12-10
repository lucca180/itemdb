/**
 * Restock Review 2026, stage 2 (read-only): for every item bought or lost in extract.jsonl, its
 * name, image and confirmed price history; and the username of every user. Writes lookup.json.
 *
 *   yarn tsx scripts/restock-review-2026/lookup.ts [--out=dir]
 */
import { writeFileSync } from 'node:fs';
import { Prisma } from '@prisma/generated/client';
import {
  END_MS,
  ExtractRecord,
  FILES,
  Lookup,
  START_MS,
  createPrisma,
  log,
  readJsonl,
} from './shared';

const prisma = createPrisma();

const chunks = <T>(values: T[], size: number) =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, i) =>
    values.slice(i * size, (i + 1) * size)
  );

async function main() {
  const records = readJsonl<ExtractRecord>(FILES.extract);
  const itemIds = new Set<number>();
  for (const record of records) {
    for (const [id] of record.buys) itemIds.add(id);
    for (const [id] of record.lost) itemIds.add(id);
  }
  log(`${records.length} users, ${itemIds.size} items`);

  const lookup: Lookup = { items: {}, prices: {}, usernames: {} };
  const byIid: Record<number, string> = {};

  for (const batch of chunks([...itemIds], 1000)) {
    const rows = await prisma.$queryRaw<
      { internal_id: number; item_id: number; name: string; image: string | null }[]
    >`SELECT internal_id, item_id, name, image FROM Items WHERE item_id IN (${Prisma.join(batch)})`;
    for (const row of rows) {
      lookup.items[row.item_id] = { iid: row.internal_id, name: row.name, image: row.image ?? '' };
      byIid[row.internal_id] = String(row.item_id);
    }
  }
  log(`${Object.keys(lookup.items).length} items found`);

  // confirmed prices only (manual_check null), through the (item_iid, addedAt, manual_check) index:
  // the last one before the period (still valid on Jan 1) plus the ones inside it
  const iids = Object.keys(byIid).map(Number);
  let priceRows = 0;
  for (const batch of chunks(iids, 500)) {
    const ids = Prisma.join(batch);
    const rows = await prisma.$queryRaw<{ item_iid: number; addedAt: Date; price: unknown }[]>`
      SELECT p.item_iid, p.addedAt, p.price FROM ItemPrices p
      JOIN (
        SELECT item_iid, MAX(addedAt) addedAt FROM ItemPrices
        WHERE item_iid IN (${ids}) AND manual_check IS NULL AND addedAt < ${new Date(START_MS)}
        GROUP BY item_iid
      ) last ON last.item_iid = p.item_iid AND last.addedAt = p.addedAt
      WHERE p.manual_check IS NULL
      UNION ALL
      SELECT item_iid, addedAt, price FROM ItemPrices
      WHERE item_iid IN (${ids}) AND manual_check IS NULL
        AND addedAt >= ${new Date(START_MS)} AND addedAt < ${new Date(END_MS)}
      ORDER BY item_iid, addedAt`;
    for (const row of rows) {
      (lookup.prices[byIid[row.item_iid]] ??= []).push([
        new Date(row.addedAt).getTime(),
        Number(row.price),
      ]);
    }
    priceRows += rows.length;
  }
  log(`${priceRows} prices for ${Object.keys(lookup.prices).length} items`);

  for (const batch of chunks(
    records.map((r) => r.user_id),
    1000
  )) {
    const rows = await prisma.$queryRaw<{ id: string; username: string | null }[]>`
      SELECT id, username FROM User WHERE id IN (${Prisma.join(batch)})`;
    for (const row of rows) if (row.username) lookup.usernames[row.id] = row.username;
  }
  log(`${Object.keys(lookup.usernames).length} usernames`);

  writeFileSync(FILES.lookup, JSON.stringify(lookup));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
