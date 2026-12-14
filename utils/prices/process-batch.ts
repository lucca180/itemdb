import { Prisma } from '@prisma/generated/client';
import { Decimal } from '@prisma/client/runtime/client';
import prisma from '@utils/prisma';
import type { PriceHistory } from '@utils/prices/process-helpers';
import type { PriceSkipReason } from '@utils/prices/pricing3';

/** Price rows of an item that the update/inflation rules look at (newest first). */
export const PRICE_HISTORY_LIMIT = 40;

/** Max item ids one POST /prices/process call accepts. */
export const MAX_PROCESS_IDS = 500;

/**
 * Reads `ids` from a POST /prices/process body.
 * undefined → null (caller uses the queue query); anything else must be a non-empty
 * list of positive integers, deduplicated, up to MAX_PROCESS_IDS.
 */
export const parseProcessIds = (raw: unknown): number[] | null | 'invalid' => {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_PROCESS_IDS) return 'invalid';

  const ids = raw.map((x) => (typeof x === 'string' && x.trim() !== '' ? Number(x) : x));
  if (!ids.every((x) => typeof x === 'number' && Number.isInteger(x) && x > 0)) return 'invalid';

  return Array.from(new Set(ids as number[]));
};

/** Turns the per-item skip reasons into counts per reason. */
export const countReasons = (reasons: Record<number, PriceSkipReason | 'error'>) => {
  const counts: Partial<Record<PriceSkipReason | 'error', number>> = {};

  for (const reason of Object.values(reasons)) {
    counts[reason] = (counts[reason] ?? 0) + 1;
  }

  return counts;
};

type RawHistoryRow = {
  internal_id: number;
  item_iid: number;
  price: Decimal | string | number;
  addedAt: Date | string;
  noInflation_id: number | null;
  manual_check: string | null;
};

/** Groups raw history rows by item, newest first, capped at PRICE_HISTORY_LIMIT per item. */
export const groupHistoryByItem = (itemIds: number[], rows: RawHistoryRow[]) => {
  const map = new Map<number, PriceHistory[]>(itemIds.map((id) => [id, []]));

  for (const row of rows) {
    const itemId = Number(row.item_iid);
    const list = map.get(itemId);
    if (!list) continue;

    list.push({
      internal_id: Number(row.internal_id),
      price: new Decimal(row.price),
      addedAt: new Date(row.addedAt),
      noInflation_id: row.noInflation_id === null ? null : Number(row.noInflation_id),
      manual_check: row.manual_check,
    });
  }

  // UNION ALL does not keep any order across (or inside) its parts
  for (const list of map.values()) {
    list.sort((a, b) => b.addedAt.getTime() - a.addedAt.getTime());
    list.splice(PRICE_HISTORY_LIMIT);
  }

  return map;
};

/**
 * Latest PRICE_HISTORY_LIMIT prices of each item in one round trip.
 * One `LIMIT` subquery per item keeps each read on the (item_iid, addedAt) index,
 * so items with a long price history don't read all of it.
 */
export const getPriceHistories = async (itemIds: number[]) => {
  if (!itemIds.length) return groupHistoryByItem([], []);

  const parts = itemIds.map(
    (id) => Prisma.sql`(
      SELECT internal_id, item_iid, price, addedAt, noInflation_id, manual_check
      FROM ItemPrices WHERE item_iid = ${id}
      ORDER BY addedAt DESC LIMIT ${PRICE_HISTORY_LIMIT}
    )`
  );

  const rows = await prisma.$queryRaw<RawHistoryRow[]>(Prisma.join(parts, ' UNION ALL '));

  return groupHistoryByItem(itemIds, rows);
};
