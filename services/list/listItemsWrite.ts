/**
 * INTERNAL MODULE — do not import this file directly. Go through `@services/ListService`
 * (enforced by `tests/lists/listItemsWrite.guard.test.ts`).
 */
/**
 * Sole authorized module for mutating `ListItems` rows.
 *
 * Every exported write runs inside a transaction and refreshes `UserList.visibleItemCount`
 * via {@link countSql} so the cached count stays consistent with non-hidden items.
 */
import { UTCDate } from '@date-fns/utc';
import { Prisma } from '@prisma/generated/client';
import type { ListItemInfo } from '@types';
import { countSql } from '@services/list/listCount';
import { invalidateListItemIds } from '@services/list/listItemsV2Cache';
import prisma from '@utils/prisma';

type DbClient = typeof prisma | Prisma.TransactionClient;

/** Payload for bulk PUT upserts (`item_iid` and numeric fields arrive as strings from the API). */
export type PutListItemInput = {
  item_iid: string;
  capValue: string | undefined;
  amount: string | undefined;
  imported: boolean;
};

export type UpsertItemsOptions = {
  addAmounts?: boolean;
};

/** `ListItems.amount` is a signed INT; summed amounts are clamped to it. */
const MAX_LIST_ITEM_AMOUNT = 2_147_483_647;

type ListItemRow = {
  list_id: number;
  item_iid: number;
  capValue?: number | null;
  isHighlight?: boolean;
  isHidden?: boolean;
  amount?: number;
  seriesStart?: Date | string | null;
  seriesEnd?: Date | string | null;
};

/** Batch mutations applied by dynamic list sync in a single transaction. */
export type DynamicItemChanges = {
  create?: ListItemRow[];
  deleteByInternalId?: number[];
  deleteByIid?: number[];
};

/**
 * Runs a write callback inside `$transaction`, then recalculates `visibleItemCount`
 * for every affected list (deduplicated).
 */
async function withItemWrite<T>(
  listIds: number[],
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  const uniqueListIds = [...new Set(listIds)];
  const result = await prisma.$transaction(async (tx) => {
    const writeResult = await fn(tx);
    for (const listId of uniqueListIds) {
      await countSql(listId, tx);
    }
    return writeResult;
  });
  // API list-id Redis cache only — run after commit so readers never see stale membership.
  await invalidateListItemIds(uniqueListIds);
  return result;
}

/** Bumps `UserList.updatedAt` after an item mutation. */
async function touchList(listId: number, tx: DbClient) {
  return tx.userList.update({
    where: { internal_id: listId },
    data: { updatedAt: new Date() },
  });
}

const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;

const isInt32 = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= INT32_MIN && (value as number) <= INT32_MAX;

/** Series dates are stored at 18:00 UTC of the given day; `null` for empty/missing values. */
function toSeriesDate(value: unknown): Date | null | undefined {
  if (!value) return null;
  if (typeof value !== 'string') return undefined;
  const date = new UTCDate(new UTCDate(value).setHours(18));
  const year = date.getUTCFullYear();
  // DATETIME only holds years 1000–9999
  return Number.isNaN(date.getTime()) || year < 1000 || year > 9999 ? undefined : date;
}

/**
 * `YYYY-MM-DD HH:MM:SS` in UTC, the format JSON_TABLE reads into DATETIME. `undefined` stays
 * `undefined` (the date is kept), empty or `null` clears it.
 */
const toSqlSeriesDate = (value: unknown) => {
  if (value === undefined) return undefined;
  const date = toSeriesDate(value);
  return date ? date.toISOString().slice(0, 19).replace('T', ' ') : null;
};

/**
 * Checks an `updateItems` payload with the rules Prisma used to enforce. JSON_TABLE converts bad
 * values without failing ("abc" → 0, 1.7 → 2, a bad date → 0000-00-00, which breaks reading the
 * list), so nothing reaches the query unless it passes here.
 *
 * @returns A message describing the first invalid field, or `null` when the payload is valid.
 */
export function getInvalidItemUpdate(items: ListItemInfo[]): string | null {
  if (!Array.isArray(items)) return 'itemInfo must be an array';

  for (const item of items as unknown as Record<string, unknown>[]) {
    if (!item || typeof item !== 'object') return 'itemInfo entries must be objects';

    const id = item.internal_id;
    if (!isInt32(id) || id <= 0) return 'internal_id must be a positive integer';

    for (const field of ['capValue', 'order'] as const) {
      const value = item[field];
      if (value !== undefined && value !== null && !isInt32(value))
        return `${field} of ${id} must be an integer or null`;
    }

    if (item.amount !== undefined && !isInt32(item.amount))
      return `amount of ${id} must be an integer`;

    for (const field of ['isHighlight', 'isHidden'] as const) {
      const value = item[field];
      if (value !== undefined && typeof value !== 'boolean')
        return `${field} of ${id} must be a boolean`;
    }

    for (const field of ['seriesStart', 'seriesEnd'] as const) {
      if (toSeriesDate(item[field]) === undefined) return `${field} of ${id} must be a valid date`;
    }
  }

  return null;
}

/**
 * Updates metadata on existing list items (POST `action=update`).
 *
 * Mutates cap value, order, highlight/hidden flags, amount, and series dates.
 * Does not change `list_id` or `item_iid`.
 *
 * A single UPDATE joined to the payload through JSON_TABLE: reordering a big list sends every
 * item, and one update per item took 15s+ for ~4k items (ITEMDB-89J).
 *
 * @param listId - Target list `internal_id`.
 * @param items - Rows identified by `internal_id`; fields left `undefined` keep their value,
 *   `null` (or an empty series date) clears it.
 * @throws When the payload fails {@link getInvalidItemUpdate}.
 */
export async function updateItems(listId: number, items: ListItemInfo[]) {
  const invalid = getInvalidItemUpdate(items);
  if (invalid) throw new Error(`Invalid list item update: ${invalid}`);
  if (!items.length) return;

  await withItemWrite([listId], (tx) => tx.$executeRaw(buildUpdateItemsQuery(listId, items)));
}

/** The UPDATE run by {@link updateItems}; only for an already validated payload. */
export function buildUpdateItemsQuery(listId: number, items: ListItemInfo[]) {
  // JSON.stringify drops undefined keys, which EXISTS PATH below reads as "not provided".
  const payload = JSON.stringify(
    items.map((item) => ({
      internal_id: item.internal_id,
      capValue: item.capValue,
      order: item.order,
      isHighlight: item.isHighlight,
      isHidden: item.isHidden,
      amount: item.amount,
      seriesStart: toSqlSeriesDate(item.seriesStart),
      seriesEnd: toSqlSeriesDate(item.seriesEnd),
    }))
  );

  return Prisma.sql`
      UPDATE ListItems l
      JOIN JSON_TABLE(${payload}, '$[*]' COLUMNS (
        internal_id INT PATH '$.internal_id',
        cap_value INT PATH '$.capValue',
        has_cap_value INT EXISTS PATH '$.capValue',
        item_order INT PATH '$.order',
        has_order INT EXISTS PATH '$.order',
        is_highlight BOOLEAN PATH '$.isHighlight',
        has_is_highlight INT EXISTS PATH '$.isHighlight',
        is_hidden BOOLEAN PATH '$.isHidden',
        has_is_hidden INT EXISTS PATH '$.isHidden',
        amount INT PATH '$.amount',
        has_amount INT EXISTS PATH '$.amount',
        series_start DATETIME PATH '$.seriesStart',
        has_series_start INT EXISTS PATH '$.seriesStart',
        series_end DATETIME PATH '$.seriesEnd',
        has_series_end INT EXISTS PATH '$.seriesEnd'
      )) v ON v.internal_id = l.internal_id
      SET
        l.capValue = IF(v.has_cap_value, v.cap_value, l.capValue),
        l.\`order\` = IF(v.has_order, v.item_order, l.\`order\`),
        l.isHighlight = IF(v.has_is_highlight, v.is_highlight, l.isHighlight),
        l.isHidden = IF(v.has_is_hidden, v.is_hidden, l.isHidden),
        l.amount = IF(v.has_amount, v.amount, l.amount),
        l.seriesStart = IF(v.has_series_start, v.series_start, l.seriesStart),
        l.seriesEnd = IF(v.has_series_end, v.series_end, l.seriesEnd),
        l.updatedAt = NOW()
      WHERE l.list_id = ${listId}
    `;
}

/**
 * Sets series dates of some list items. Runs inside the caller's transaction, because the dates
 * are saved together with the list context they come from. Visibility doesn't change, so
 * `visibleItemCount` needs no refresh.
 */
export async function setItemsSeriesDates(
  listId: number,
  rows: { internal_id: number; seriesStart: Date | null; seriesEnd: Date | null }[],
  tx: Prisma.TransactionClient
) {
  // most rows end up with the same dates: one query per pair
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = `${row.seriesStart?.getTime()}|${row.seriesEnd?.getTime()}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  for (const group of groups.values()) {
    const { seriesStart, seriesEnd } = group[0];
    await tx.listItems.updateMany({
      where: { list_id: listId, internal_id: { in: group.map((row) => row.internal_id) } },
      data: { seriesStart, seriesEnd },
    });
  }
}

/**
 * Hard-deletes list items by row `internal_id` (POST `action=delete`).
 *
 * @param listId - Source list; used for count refresh and `updatedAt`.
 * @param internalIds - `ListItems.internal_id` values to remove.
 * @returns Prisma `deleteMany` result (e.g. `count` of deleted rows).
 */
export async function deleteItemsByInternalId(listId: number, internalIds: number[]) {
  return withItemWrite([listId], async (tx) => {
    const deleteResult = await tx.listItems.deleteMany({
      where: { internal_id: { in: internalIds }, list_id: listId },
    });
    await touchList(listId, tx);
    return deleteResult;
  });
}

/**
 * Copies items into another list, optionally removing them from the source (POST move/copy).
 *
 * Uses `createMany` with `skipDuplicates` on the destination. When `move` is true, deletes
 * the source rows by `internal_id` and refreshes counts on both lists.
 *
 * @returns Prisma `createMany` result from the destination insert.
 */
export async function moveOrCopyItems({
  sourceListId,
  destListId,
  items,
  move,
}: {
  sourceListId: number;
  destListId: number;
  items: ListItemInfo[];
  move: boolean;
}) {
  const listIds = move ? [destListId, sourceListId] : [destListId];
  const ids = items.map((item) => item.internal_id);

  return withItemWrite(listIds, async (tx) => {
    const createResult = await tx.listItems.createMany({
      data: items.map((item) => ({
        list_id: destListId,
        item_iid: item.item_iid,
        capValue: item.capValue,
        isHighlight: item.isHighlight,
        isHidden: item.isHidden,
        amount: item.amount,
        seriesStart: item.seriesStart,
        seriesEnd: item.seriesEnd,
      })),
      skipDuplicates: true,
    });

    if (move) {
      await tx.listItems.deleteMany({
        where: { internal_id: { in: ids }, list_id: sourceListId },
      });
    }

    await tx.userList.updateMany({
      where: { internal_id: { in: move ? [destListId, sourceListId] : [destListId] } },
      data: { updatedAt: new Date() },
    });

    return createResult;
  });
}

/**
 * Bulk upserts items via raw SQL (HTTP PUT on list items).
 *
 * Inserts new rows or updates `capValue`, `amount`, `imported`, and `updatedAt` on duplicate
 * `(list_id, item_iid)`. Omitted `capValue` / `amount` keep the existing value on duplicates.
 * No-op when `items` is empty.
 *
 * @param options.addAmounts - Add provided amounts to existing rows instead of replacing them.
 * @returns `true` when rows were written, `null` when there was nothing to upsert.
 */
export async function upsertItems(
  listId: number,
  items: PutListItemInput[],
  options: UpsertItemsOptions = {}
) {
  if (items.length === 0) return null;
  const upsertQueries = buildBulkListItemsUpsertQueries(listId, items, options);

  return withItemWrite([listId], async (tx) => {
    for (const query of upsertQueries) {
      await tx.$executeRaw(query);
    }
    await touchList(listId, tx);
    return true;
  });
}

/**
 * Soft-hides items by game `item_iid` (DELETE with `hide=true`).
 *
 * Sets `isHidden = true`; rows remain in the table and are excluded from `visibleItemCount`.
 */
export async function hideItems(listId: number, itemIids: number[]) {
  return withItemWrite([listId], async (tx) => {
    await tx.listItems.updateMany({
      where: { list_id: listId, item_iid: { in: itemIids } },
      data: { isHidden: true },
    });
    await touchList(listId, tx);
  });
}

/**
 * Permanently removes items by game `item_iid` (DELETE with `hide=false`).
 *
 * Unlike {@link hideItems}, rows are deleted from `ListItems`.
 */
export async function removeItems(listId: number, itemIids: number[]) {
  return withItemWrite([listId], async (tx) => {
    await tx.listItems.deleteMany({
      where: { list_id: listId, item_iid: { in: itemIids } },
    });
    await touchList(listId, tx);
  });
}

/**
 * Applies batched create/delete operations for dynamic list sync.
 *
 * Runs all mutations and a single {@link countSql} refresh in one transaction.
 * Empty or omitted change arrays are skipped.
 * Retries transient write conflicts (P2034/P2028); `createMany` uses `skipDuplicates`
 * so concurrent syncs of the same list do not fail on the unique `(list_id, item_iid)` key.
 *
 * @param listId - List receiving creates and `deleteByIid` removals.
 * @param changes - Optional `create`, `deleteByInternalId`, and `deleteByIid` batches.
 */
export async function applyDynamicItemChanges(listId: number, changes: DynamicItemChanges) {
  const creates = changes.create ?? [];
  const deleteByInternalId = changes.deleteByInternalId ?? [];
  const deleteByIid = changes.deleteByIid ?? [];

  if (!creates.length && !deleteByInternalId.length && !deleteByIid.length) {
    return;
  }

  const maxRetries = 3;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      await prisma.$transaction(async (tx) => {
        if (creates.length) {
          await tx.listItems.createMany({ data: creates, skipDuplicates: true });
        }
        if (deleteByInternalId.length) {
          await tx.listItems.deleteMany({
            where: { internal_id: { in: deleteByInternalId }, list_id: listId },
          });
        }
        if (deleteByIid.length) {
          await tx.listItems.deleteMany({
            where: { list_id: listId, item_iid: { in: deleteByIid } },
          });
        }
        await countSql(listId, tx);
      });
      await invalidateListItemIds([listId]);
      return;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code && ['P2034', 'P2028'].includes(code) && attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** attempt));
        continue;
      }
      throw error;
    }
  }
}

/** Parses an optional numeric string field; empty/missing/invalid values return `null`. */
function toOptionalNumber(value: string | undefined): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Builds parameterized `INSERT … ON DUPLICATE KEY UPDATE` queries for {@link upsertItems}.
 *
 * Omitted `capValue` / `amount` keep the existing value on duplicate rows (new rows get the
 * column defaults), so items are grouped by which fields they provide — one query per group.
 */
function buildBulkListItemsUpsertQueries(
  listId: number,
  items: PutListItemInput[],
  { addAmounts = false }: UpsertItemsOptions
) {
  const groups = new Map<string, { hasCap: boolean; hasAmount: boolean; values: Prisma.Sql[] }>();

  for (const item of items) {
    const capValue = toOptionalNumber(item.capValue);
    const amount = toOptionalNumber(item.amount);
    const hasCap = capValue !== null;
    const hasAmount = amount !== null;
    const key = `${hasCap}-${hasAmount}`;

    const group = groups.get(key) ?? { hasCap, hasAmount, values: [] };
    group.values.push(Prisma.sql`(
      ${listId},
      ${Number(item.item_iid)},
      ${capValue ?? 0},
      ${amount ?? 1},
      ${item.imported ?? false},
      NOW()
    )`);
    groups.set(key, group);
  }

  return [...groups.values()].map(({ hasCap, hasAmount, values }) => {
    const updates = [
      hasCap && Prisma.sql`capValue = VALUES(capValue)`,
      hasAmount &&
        (addAmounts
          ? Prisma.sql`amount = LEAST(amount + VALUES(amount), ${MAX_LIST_ITEM_AMOUNT})`
          : Prisma.sql`amount = VALUES(amount)`),
      Prisma.sql`imported = VALUES(imported)`,
      Prisma.sql`updatedAt = NOW()`,
    ].filter((sql): sql is Prisma.Sql => !!sql);

    return Prisma.sql`
      INSERT INTO ListItems (
        list_id,
        item_iid,
        capValue,
        amount,
        imported,
        updatedAt
      )
      VALUES ${Prisma.join(values)}
      ON DUPLICATE KEY UPDATE ${Prisma.join(updates)}
    `;
  });
}
