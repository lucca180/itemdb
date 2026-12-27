import { Items as Item, ItemProcess, ItemColor, Prisma } from '@prisma/generated/client';
import pMap from 'p-map';
import prisma from '@utils/prisma';
import { allBooksCats, allFoodsCats, allPlayCats, genItemKey, slugify } from '@utils/utils';
import { revalidateAppCache, HomeRevalidateTags } from '@utils/item/revalidateItem';
import { claimItemSlugs } from '@utils/slugRedirect';
import { getColorThiefItemColors } from '@utils/item/itemColorThief';
import { detectWearable } from '@utils/item/detectWearable';
import { createItemSlug } from '@utils/item/itemSlug';
import { processOpenableItems } from '@pages/api/v1/items/open';
import { sendNewItemsHook } from '@utils/discord-hooks';
import { syncAllDynamicLists } from '@pages/api/v1/lists/sync';
import { LogService } from '@services/ActionLogService';
import {
  mergeItemFieldKey,
  decodeItemTextFields,
  stripIgnoredSpecialTypes,
} from '@utils/item/itemFieldMerge';
import { parseConflictField } from '@utils/manualCheck/itemProcessDiff';
import type { ItemData } from '@types';

type ValueOf<T> = T[keyof T];

const ITEM_PROCESS_DB_CONCURRENCY = 7;
const ITEM_PROCESS_PALETTE_CONCURRENCY = 10;
const ITEM_PROCESS_OPENABLE_CONCURRENCY = 5;

const DUPLICATE_NAME_ERROR = 'More than one entry exists with the same name.';

export type ProcessItemQueueOptions = {
  limit?: number;
  offset?: number;
  checkAll?: boolean;
  skipColors?: boolean;
};

export type ProcessItemQueueResult = {
  created: number;
  colorsCreated: number;
  processed: number;
  manualChecks: unknown[];
};

export type ProcessContext = {
  usedSlugs: Set<string>;
  manualChecks: unknown[];
};

export type ItemChangesLog = {
  [key in keyof Item | keyof ItemData]?: {
    oldVal: unknown;
    newVal: unknown;
  };
};

/** Drain the ItemProcess queue into Items (same behavior as POST /api/v1/items/process). */
export async function processItemProcessQueue(
  options: ProcessItemQueueOptions = {}
): Promise<ProcessItemQueueResult> {
  let limit = Number(options.limit);
  limit = isNaN(limit) ? 300 : limit;
  limit = Math.min(limit, 5000);

  let offset = Number(options.offset);
  offset = isNaN(offset) ? 0 : offset;

  const checkAll = options.checkAll === true;
  const skipColors = options.skipColors === true;

  const ctx: ProcessContext = {
    usedSlugs: new Set<string>(),
    manualChecks: [],
  };

  const processList = await prisma.itemProcess.findMany({
    where: {
      language: 'en',
      processed: checkAll ? undefined : false,
      manual_check: checkAll ? undefined : null,
    },
    take: limit,
    skip: offset * limit,
  });

  const uniqueNames = [...processList].filter(
    (value, index, self) =>
      index === self.findIndex((t) => genItemKey(t, true) === genItemKey(value, true))
  );

  const deleteIds: number[] = [];
  const groupsToProcess: ItemProcess[][][] = [];

  for (const item of uniqueNames) {
    const allItemData = processList.filter((x) => genItemKey(x, true) === genItemKey(item, true));
    const variants = splitRowsByItemId(allItemData);

    deleteIds.push(...variants.flat().map((x) => x.internal_id));
    groupsToProcess.push(variants);
  }

  let itemAddList = (
    await pMap(groupsToProcess, (variants) => processItemVariants(variants, ctx), {
      concurrency: ITEM_PROCESS_DB_CONCURRENCY,
    })
  ).flat() as Item[];

  const itemColorAddList = (
    await pMap(itemAddList, getColorThiefItemColors, {
      concurrency: ITEM_PROCESS_PALETTE_CONCURRENCY,
    })
  )
    .flat()
    .filter((x) => !!x) as ItemColor[];

  itemAddList = itemAddList.filter(
    (x) => skipColors || itemColorAddList.some((y) => y.image_id === x.image_id)
  );

  const result = await prisma.$transaction([
    prisma.items.createMany({ data: itemAddList, skipDuplicates: true }),
    prisma.itemColor.createMany({
      data: itemColorAddList,
      skipDuplicates: true,
    }),
    prisma.itemProcess.updateMany({
      where: {
        internal_id: { in: deleteIds },
        manual_check: null,
      },
      data: {
        processed: true,
      },
    }),
  ]);

  const newItems = result[0].count;
  await Promise.all([
    newItems ? sendNewItemsHook(newItems) : undefined,
    processOpenables(),
    newItems ? syncAllDynamicLists() : undefined,
  ]);

  if (newItems) {
    // a new item may take the old slug of a renamed one: it wins over the redirect
    await claimItemSlugs(
      itemAddList.map((item) => item.slug).filter((slug): slug is string => !!slug)
    );

    await revalidateAppCache([
      HomeRevalidateTags.latestItems,
      HomeRevalidateTags.latestWearableItems,
      HomeRevalidateTags.newItemCount,
      HomeRevalidateTags.trendingItems,
    ]);
  }

  return {
    created: result[0].count,
    colorsCreated: result[1].count,
    processed: result[2].count,
    manualChecks: ctx.manualChecks,
  };
}

/**
 * Splits rows of the same name and image into one group per item_id: different ids are different
 * items. Rows without an item_id join the only id of the batch; with several ids there is no way to
 * tell which item they belong to, so they are left out and stay in the queue for the next run.
 */
function splitRowsByItemId(rows: ItemProcess[]): ItemProcess[][] {
  const itemIds = [...new Set(rows.map((row) => row.item_id).filter((id) => !!id))];
  if (itemIds.length < 2) return [rows];

  return itemIds.map((id) => rows.filter((row) => row.item_id === id));
}

/**
 * Processes the variants of one name in order, never in parallel: each one has to see the slug and
 * the item_id the previous one took.
 */
async function processItemVariants(
  variants: ItemProcess[][],
  ctx: ProcessContext
): Promise<Partial<Item>[]> {
  const created: Partial<Item>[] = [];

  for (const rows of variants) {
    const merged = decodeItemTextFields(mergeItemProcessRows(rows[0], rows));
    const item = await processItemGroup(merged, rows, ctx);
    if (item) created.push(item);
  }

  return created;
}

/**
 * Folds same-item queue rows into `base`: fields `base` is missing are filled from the other rows,
 * the first row holding a value wins.
 */
export function mergeItemProcessRows(base: ItemProcess, rows: ItemProcess[]): ItemProcess {
  const merged = { ...base } as ItemProcess;

  for (const row of rows) {
    for (const key of Object.keys(merged) as Array<keyof ItemProcess>) {
      (merged as Record<keyof ItemProcess, ValueOf<ItemProcess>>)[key] ||= row[key] ?? merged[key];
    }
  }

  return merged;
}

/**
 * Field mapping for a brand-new Items row from a queued ItemProcess entry.
 * Shared by the normal ingest create-path and the admin "force create" manual-check action.
 */
export function buildNewItemFields(item: ItemProcess, itemSlug: string): Partial<Item> {
  return {
    name: item.name,
    description: item.description,
    image_id: item.image_id,
    image: item.image,
    item_id: item.item_id,
    specialType: stripIgnoredSpecialTypes(item.specialType),
    category: item.category,
    rarity: item.rarity,
    weight: item.weight,
    type: item.type,
    isNC: item.isNC,
    slug: itemSlug,
    isWearable: item.isWearable,
    isNeohome: !!item.specialType?.toLowerCase().includes('neohome'),
    est_val: item.est_val,
    isBD: item.isBD,
    canEat: checkEat(item.category) && !item.isWearable ? 'true' : undefined,
    canPlay: checkPlay(item.category) && !item.isWearable ? 'true' : undefined,
    canRead: checkRead(item.category) && !item.isWearable ? 'true' : undefined,
    // NP items are never openable by default; NC items wait for drops to confirm it.
    canOpen: item.isNC ? 'unknown' : 'false',
    status: item.status,
  };
}

/** A manual check reason raised instead of being stored, so the caller can retry differently. */
class ManualCheckError {
  constructor(public reason: unknown) {}
}

/** The row that carried the value a merged batch row conflicted on, or null if it can't be told. */
function getConflictSourceId(
  merged: ItemProcess,
  reason: unknown,
  rows: ItemProcess[]
): number | null {
  const field = typeof reason === 'string' ? parseConflictField(reason) : null;
  if (!field || !(field in merged)) return null;

  const key = field as keyof ItemProcess;
  const source = rows.find((row) => decodeItemTextFields(row)[key] === merged[key]);

  return source?.internal_id ?? null;
}

/**
 * Same-key batch rows are applied merged. If that needs a manual check, each row is applied on its
 * own instead: data from rows without a conflict still lands, and only the row that holds the
 * conflicting value gets flagged. That row goes last so the pending manual check it creates doesn't
 * block the others.
 */
async function processItemGroup(
  merged: ItemProcess,
  rows: ItemProcess[],
  ctx: ProcessContext
): Promise<Partial<Item> | undefined> {
  if (rows.length === 1) return updateOrAddDB(merged, ctx);

  let reason: unknown;
  try {
    return await updateOrAddDB(merged, ctx, { rethrowManualCheck: true });
  } catch (e) {
    if (!(e instanceof ManualCheckError)) throw e;
    reason = e.reason;
  }

  const sourceId = getConflictSourceId(merged, reason, rows);
  const ordered = [
    ...rows.filter((row) => row.internal_id !== sourceId),
    ...rows.filter((row) => row.internal_id === sourceId),
  ];

  let created: Partial<Item> | undefined;
  for (const row of ordered) {
    const result = await updateOrAddDB(row, ctx);
    created ??= result;
  }

  return created;
}

export async function updateOrAddDB(
  item: ItemProcess,
  ctx: ProcessContext,
  options: { rethrowManualCheck?: boolean } = {}
): Promise<Partial<Item> | undefined> {
  item = decodeItemTextFields(item);

  try {
    if (!item.image_id || !item.image || !item.name) throw 'invalid data';

    if (!slugify(item.name)) throw 'invalid data';

    // An item_id tells same-name items apart, so a pending duplicate-name row doesn't block it.
    const manualCheck = await prisma.itemProcess.findFirst({
      where: {
        manual_check: {
          not: null,
          ...(item.item_id ? { notIn: [DUPLICATE_NAME_ERROR] } : {}),
        },
        processed: false,
        OR: [
          { name: item.name, image_id: item.image_id },
          item.item_id ? { item_id: item.item_id } : {},
        ],
      },
    });

    if (manualCheck) {
      throw manualCheck.manual_check;
    }

    const dbItemListPromise = prisma.items.findMany({
      where: {
        OR: [
          {
            name: item.name,
            image_id: item.image_id,
          },
          item.item_id ? { item_id: item.item_id } : {},
        ],
      },
    });

    const itemSlugPromise = createItemSlug(item.name, { reserved: ctx.usedSlugs });

    const [dbItemList, itemSlug] = await Promise.all([dbItemListPromise, itemSlugPromise]);

    const noMatchAtAll = dbItemList.length === 0;
    const itemIdVariation =
      !!item.item_id &&
      dbItemList.length > 0 &&
      dbItemList.every((x) => x.item_id && x.item_id !== item.item_id);

    if (noMatchAtAll) {
      // Neither name+image_id nor item_id matched anything. Before creating a new row, check
      // whether this is actually a rename or a re-art of an existing item rather than a genuinely
      // new item — name+image_id alone silently misses renames (image matches, name doesn't) and
      // re-arts (name matches, image doesn't).
      // Renames match any row, even without a confirmed item_id: name typos fixed later on
      // prize-code/event items (which rarely get an item_id) would otherwise duplicate.
      // With an item_id, only rows without one can be a rename: a row with a different item_id
      // is a different item that reuses the art (e.g. capsule variants).
      const renameGuard = await prisma.items.findFirst({
        where: {
          image_id: item.image_id,
          name: { not: item.name },
          ...(item.item_id ? { item_id: null } : {}),
        },
        select: { internal_id: true },
      });
      if (renameGuard) throw `'name' Merge Conflict with (${renameGuard.internal_id})`;

      // Re-arts still require a confirmed item_id: a shared name alone is a weaker signal.
      // Skipped when the incoming row has an item_id: no row has it (noMatchAtAll), so any hit
      // would carry a different item_id, i.e. a different item with the same name.
      const reArtGuard = item.item_id
        ? null
        : await prisma.items.findFirst({
            where: {
              name: item.name,
              image_id: { not: item.image_id },
              item_id: { not: null },
            },
            select: { internal_id: true },
          });
      if (reArtGuard) throw `'image' Merge Conflict with (${reArtGuard.internal_id})`;
    }

    if (noMatchAtAll || itemIdVariation) {
      if (!item.isWearable) item.isWearable = await detectWearable(item.image).catch(() => false);
      ctx.usedSlugs.add(itemSlug);
      return buildNewItemFields(item, itemSlug);
    }

    let dbItem = dbItemList[0];

    if (dbItemList.length > 1) {
      const sameItemId = dbItemList.filter((x) => x.item_id === item.item_id);
      if (sameItemId.length === 1) dbItem = sameItemId[0];
      else throw DUPLICATE_NAME_ERROR;
    }

    const changeObj = {} as ItemChangesLog;
    const wasNC = dbItem.isNC;

    let hasChange = false;
    for (const key of Object.keys(dbItem) as Array<keyof typeof dbItem>) {
      if (['internal_id', 'addedAt', 'updatedAt', 'hash'].includes(key)) continue;
      const temp = dbItem[key];

      if (mergeItemFieldKey(dbItem, item, key) === 'continue') continue;

      hasChange ||= dbItem[key] !== temp;

      if (dbItem[key] !== temp) {
        logChanges(changeObj, temp, dbItem[key], key);
      }
    }

    if (!hasChange) return undefined;

    // An item that just became NC may be openable after all: reopen it for drop evidence.
    const reopenCanOpen = !wasNC && dbItem.isNC && dbItem.canOpen === 'false';
    if (reopenCanOpen) logChanges(changeObj, 'false', 'unknown', 'canOpen');

    const updatedItem: Prisma.ItemsUpdateArgs['data'] = {
      item_id: dbItem.item_id,
      name: dbItem.name,
      description: dbItem.description,
      image_id: dbItem.image_id,
      image: dbItem.image,
      specialType: dbItem.specialType,
      category: dbItem.category,
      rarity: dbItem.rarity,
      weight: dbItem.weight,
      isNC: dbItem.isNC,
      type: dbItem.type,
      isWearable: dbItem.isWearable,
      isNeohome: !!dbItem.specialType?.toLowerCase().includes('neohome'),
      est_val: dbItem.est_val,
      status: dbItem.status,
      isBD: dbItem.isBD,
      canEat:
        dbItem.canEat === 'unknown' && checkEat(dbItem.category) && !dbItem.isWearable
          ? 'true'
          : undefined,
      canPlay:
        dbItem.canPlay === 'unknown' && checkPlay(dbItem.category) && !dbItem.isWearable
          ? 'true'
          : undefined,
      canRead:
        dbItem.canRead === 'unknown' && checkRead(dbItem.category) && !dbItem.isWearable
          ? 'true'
          : undefined,
      canOpen: reopenCanOpen ? 'unknown' : undefined,
      updatedAt: new Date(),
    };

    await prisma.items.update({
      data: updatedItem,
      where: { internal_id: dbItem.internal_id },
    });

    await LogService.createLog(
      'itemUpdate',
      changeObj as Prisma.InputJsonValue,
      dbItem.internal_id.toString()
    );

    return undefined;
  } catch (e: any) {
    if (!['P2002'].includes(e?.code) && typeof e !== 'string') {
      console.error({ error: e, item });
      throw { error: e, item };
    }

    if (options.rethrowManualCheck) throw new ManualCheckError(e);

    await prisma.itemProcess.update({
      data: { manual_check: typeof e == 'string' ? e : e.code },
      where: { internal_id: item.internal_id },
    });

    ctx.manualChecks.push({ error: e, item });

    return undefined;
  }
}

async function processOpenables() {
  const queue = await prisma.openableQueue.findMany({
    where: {
      processed: false,
      manual_check: null,
    },
  });

  await pMap(
    queue,
    async (openable) => {
      try {
        await processOpenableItems(openable);
        await prisma.openableQueue.update({
          data: {
            processed: true,
          },
          where: {
            internal_id: openable.internal_id,
          },
        });
      } catch (e: any) {
        if (typeof e === 'string' && e.includes('unknown')) return;

        console.error(e);

        await prisma.openableQueue.update({
          data: {
            manual_check: typeof e === 'string' ? e.slice(0, 140) : e.message.slice(0, 140),
          },
          where: {
            internal_id: openable.internal_id,
          },
        });
      }
    },
    { concurrency: ITEM_PROCESS_OPENABLE_CONCURRENCY }
  );
}

const checkEat = (category?: string | null) =>
  allFoodsCats.filter((x) => x.toLowerCase() === category?.toLowerCase()).length > 0;
const checkPlay = (category?: string | null) =>
  allPlayCats.filter((x) => x.toLowerCase() === category?.toLowerCase()).length > 0;
const checkRead = (category?: string | null) =>
  allBooksCats.filter((x) => x.toLowerCase() === category?.toLowerCase()).length > 0;

const logChanges = (
  changeArr: ItemChangesLog,
  oldVal: unknown,
  newVal: unknown,
  field: keyof Item | keyof ItemData
) => {
  if (!changeArr[field]) changeArr[field] = { oldVal, newVal };
  else changeArr[field].newVal = newVal;
};
