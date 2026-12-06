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

/**
 * Updates metadata on existing list items (POST `action=update`).
 *
 * Mutates cap value, order, highlight/hidden flags, amount, and series dates.
 * Does not change `list_id` or `item_iid`.
 *
 * @param listId - Target list `internal_id`.
 * @param items - Rows identified by `internal_id`; only provided fields are written.
 */
export async function updateItems(listId: number, items: ListItemInfo[]) {
  await withItemWrite([listId], async (tx) => {
    await Promise.all(
      items.map((item) =>
        tx.listItems.updateMany({
          where: { internal_id: item.internal_id, list_id: listId },
          data: {
            capValue: item.capValue,
            updatedAt: new Date(),
            order: item.order,
            isHighlight: item.isHighlight,
            isHidden: item.isHidden,
            amount: item.amount,
            seriesStart: item.seriesStart
              ? new UTCDate(new UTCDate(item.seriesStart).setHours(18))
              : null,
            seriesEnd: item.seriesEnd
              ? new UTCDate(new UTCDate(item.seriesEnd).setHours(18))
              : null,
          },
        })
      )
    );
  });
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
