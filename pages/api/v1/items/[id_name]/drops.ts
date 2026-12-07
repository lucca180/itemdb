import type { NextApiRequest, NextApiResponse } from 'next';
import { getItem } from '.';
import { ItemData, ItemDrop, ItemOpenable, PrizePoolData } from '../../../../../types';
import { CheckAuth } from '../../../../../utils/googleCloud';
import prisma from '../../../../../utils/prisma';
import { OpenableItems, Prisma, WearableData } from '@prisma/generated/client';
import { ItemRevalidateTags, revalidateItem } from '@utils/item/revalidateItem';
import { getManyItems } from '../many';
import { redis_setDataCount } from '@utils/api/redis';
import { LogService } from '@services/ActionLogService';
import {
  AUTHORITATIVE_OPENING_IDS,
  CAPSULE_CONTENTS_SYNC_OPENING_ID,
  deduplicateCommunityDrops,
  type DropEvidenceCounts,
  evaluateDropEvidence,
  GRAM_OPTION_NOTE,
  isAuthoritativeDrop,
  isDropAcceptedFromCounts,
  MANUAL_OPENING_ID,
} from '@utils/item/itemDropEvidence';
import { maybeMarkNcItemOpenableFromDrops } from '@utils/item/markNcItemOpenableFromDrops';
import { getItemDropSources } from '@utils/item/itemDropSources';
import { ALL_ITEMS_POOL, slugifyPoolBase } from '@utils/item/prizePoolName';
import { doesLeReplaceSlot } from '@utils/item/leSlotReplacement';
import {
  buildGramOfferStats,
  getOfferChance,
  getRotatingOptions,
  isGramOptionRow,
} from '@utils/item/gramOffers';

const catType = ['trinkets', 'accessories', 'clothing', 'le', 'choice'];
const catTypeZone = ['trinkets', 'accessories', 'clothing'];
const isCategoryNote = (note: string) =>
  catType.includes(note) || !!note.match(/cat\d+y\d+/gim) || !!note.match(/cat\d+/gim);
const giftBoxes = [65354, 17434, 860];
/** Note the userscript sets on the item picked from a gram. */
const GRAM_CHOICE_NOTE = 'gram';

export const SKIP_ITEMS = [61696, 65743];

/** PATCH actions on one drop of a pool (need `drop_id`). */
const DROP_ACTIONS = ['add', 'remove', 'set-le'];
/** PATCH actions on a whole pool. */
const POOL_ACTIONS = ['rename-pool', 'delete-pool', 'move-pool'];
/** Hides the computed "unknown" pool of the item (Items.flags). */
const NO_UNKNOWN_FLAG = 'no-unknown';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  if (req.method === 'PATCH') return PATCH(req, res);

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const id_name = req.query.id_name as string;
  const id = Number(id_name);

  const itemQuery = isNaN(id) ? id_name : id;

  const item = await getItem(itemQuery);
  if (!item) return res.status(400).json({ error: 'Item not found' });

  const includeUnknownRequested = req.query.includeUnknown === 'true';
  let includeUnknown = false;
  if (includeUnknownRequested) {
    try {
      const { user } = await CheckAuth(req);
      includeUnknown = Boolean(user?.isAdmin);
    } catch {
      includeUnknown = false;
    }
  }

  const [drops, parents] = await Promise.all([
    item.useTypes.canOpen !== 'false' ? getItemDrops(item.internal_id, { includeUnknown }) : null,
    getItemParent(item.internal_id),
  ]);

  redis_setDataCount(Object.keys(drops?.drops || {}).length, req);

  return res.status(200).json({ drops: drops, parents: parents });
}

const PATCH = async (req: NextApiRequest, res: NextApiResponse) => {
  let user;
  try {
    user = (await CheckAuth(req)).user;
  } catch (e) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!user || !user.isAdmin) return res.status(401).json({ error: 'Unauthorized' });

  const id_name = req.query.id_name as string;
  const id = Number(id_name);

  const itemQuery = isNaN(id) ? id_name : id;

  const item = await getItem(itemQuery);
  if (!item) return res.status(400).json({ error: 'Item not found' });

  const { drop_id, action, poolName, isLE, newPoolName, enabled } = req.body;

  if (action === 'set-no-unknown') {
    if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'Missing parameters' });
    return setNoUnknownFlag(item.internal_id, enabled, user.id, res);
  }

  if (!action || !poolName) return res.status(400).json({ error: 'Missing parameters' });

  if (DROP_ACTIONS.includes(action) && !drop_id)
    return res.status(400).json({ error: 'Missing parameters' });

  if (![...DROP_ACTIONS, ...POOL_ACTIONS].includes(action))
    return res.status(400).json({ error: 'Invalid action' });

  const manualPoolRows = {
    parent_iid: item.internal_id,
    prizePool: poolName,
    opening_id: MANUAL_OPENING_ID,
    isManual: true,
  };

  if (action === 'add') {
    const existing = await prisma.openableItems.findFirst({
      where: { ...manualPoolRows, item_iid: drop_id },
    });

    if (!existing) {
      await prisma.openableItems.create({
        data: {
          ...manualPoolRows,
          item_iid: drop_id,
          limitedEdition: !!isLE,
        },
      });
    }
  }

  if (action === 'remove') {
    await prisma.openableItems.deleteMany({
      where: { ...manualPoolRows, item_iid: drop_id },
    });
  }

  if (action === 'set-le') {
    const updated = await prisma.openableItems.updateMany({
      where: { ...manualPoolRows, item_iid: drop_id },
      data: { limitedEdition: !!isLE },
    });

    // the item is only in this pool through sync/community rows: pin it here as LE
    if (updated.count === 0 && isLE) {
      await prisma.openableItems.create({
        data: { ...manualPoolRows, item_iid: drop_id, limitedEdition: true },
      });
    }
  }

  if (action === 'rename-pool') {
    const targetName = slugifyPoolBase(newPoolName ?? '');
    if (!targetName) return res.status(400).json({ error: 'Missing parameters' });

    await prisma.openableItems.updateMany({
      where: manualPoolRows,
      data: { prizePool: targetName },
    });
  }

  if (action === 'delete-pool') {
    await prisma.openableItems.deleteMany({ where: manualPoolRows });
  }

  // Unlike rename-pool, also moves the drops that are only in the pool through sync/community
  // rows (e.g. the computed "unknown" pool) by pinning them to the target with manual rows.
  if (action === 'move-pool') {
    const targetName = slugifyPoolBase(newPoolName ?? '');
    if (!targetName) return res.status(400).json({ error: 'Missing parameters' });

    const current = await getItemDrops(item.internal_id, { includeUnknown: true });
    const sourcePool = current?.pools[poolName];
    if (!current || !sourcePool) return res.status(400).json({ error: 'Pool not found' });

    if (targetName !== poolName) {
      await prisma.openableItems.updateMany({
        where: manualPoolRows,
        data: { prizePool: targetName },
      });
    }

    const pinned = await prisma.openableItems.findMany({
      where: { ...manualPoolRows, prizePool: targetName },
      select: { item_iid: true },
    });
    const pinnedIds = new Set(pinned.map((row) => row.item_iid));
    const toPin = Array.from(new Set(sourcePool.items)).filter((id) => !pinnedIds.has(id));

    if (toPin.length > 0) {
      await prisma.openableItems.createMany({
        data: toPin.map((item_iid) => ({
          ...manualPoolRows,
          prizePool: targetName,
          item_iid,
          limitedEdition: !!current.drops[item_iid]?.isLE,
        })),
      });
    }
  }

  const [newDrops, sources] = await Promise.all([
    getItemDrops(item.internal_id, { includeUnknown: true }),
    getItemDropSources(item.internal_id),
  ]);

  if (newDrops && (action === 'add' || action === 'set-le')) {
    await maybeMarkNcItemOpenableFromDrops(item, [Number(drop_id)]);
  }

  await revalidateItem(item.internal_id, ItemRevalidateTags.drops(item.internal_id));

  return res.status(200).json({ dropUpdate: newDrops, sources });
};

const setNoUnknownFlag = async (
  internal_id: number,
  enabled: boolean,
  uid: string,
  res: NextApiResponse
) => {
  const current = await prisma.items.findUnique({
    where: { internal_id },
    select: { flags: true },
  });

  const oldFlags = current?.flags ?? null;
  const flags = (oldFlags ?? '')
    .split(',')
    .map((flag) => flag.trim())
    .filter((flag) => flag && flag !== NO_UNKNOWN_FLAG);

  if (enabled) flags.push(NO_UNKNOWN_FLAG);

  const newFlags = flags.length ? flags.join(',') : null;

  if (newFlags !== oldFlags) {
    await prisma.items.update({ where: { internal_id }, data: { flags: newFlags } });

    await LogService.createLog(
      'itemUpdate',
      { flags: { oldVal: oldFlags, newVal: newFlags } },
      internal_id.toString(),
      uid
    );

    // flags are part of the item data, not only of the drops section
    await revalidateItem(internal_id, ItemRevalidateTags.root(internal_id));
  }

  const [newDrops, sources] = await Promise.all([
    getItemDrops(internal_id, { includeUnknown: true }),
    getItemDropSources(internal_id),
  ]);

  return res.status(200).json({ dropUpdate: newDrops, sources, itemFlags: newFlags });
};

// ---------- helpers ---------- //
export const getItemDrops = async (
  item_iid: number,
  options?: { includeUnknown?: boolean }
): Promise<ItemOpenable | null> => {
  if (SKIP_ITEMS.includes(item_iid)) return null;

  const itemProm = prisma.items.findFirst({
    where: {
      internal_id: item_iid,
    },
  });

  const dropsProm = prisma.openableItems.findMany({
    where: {
      parent_iid: item_iid,
    },
  });

  const [item, rawDrops] = await Promise.all([itemProm, dropsProm]);

  if (rawDrops.length === 0 || !item || item.canOpen === 'false') return null;

  const evidence = evaluateDropEvidence(item, rawDrops);
  const communityDrops = deduplicateCommunityDrops(rawDrops).filter((drop) =>
    evidence.acceptedItemIds.has(drop.item_iid)
  );
  const authoritativeDrops = rawDrops.filter(isAuthoritativeDrop);
  const gramOptions = rawDrops.filter(
    (drop) =>
      drop.notes?.toLowerCase().includes(GRAM_OPTION_NOTE) &&
      evidence.acceptedItemIds.has(drop.item_iid)
  );
  const drops = [...authoritativeDrops, ...communityDrops, ...gramOptions];

  if (!drops.length) return null;

  const isNoUnknown = item.flags?.includes('no-unknown');
  const hideUnknown = Boolean(isNoUnknown && !options?.includeUnknown);

  const prizePools: { [name: string]: PrizePoolData } = {};
  const dropsData: { [id: number]: ItemDrop } = {};
  const poolsData: { [id: string]: { [note: string]: number } } = {};

  const openingSet: { [id: string]: number[] } = {};

  const confirmedDrops = new Set<string>();
  const allItemIds = new Set<number>();

  // Built from the raw rows: each opening_id is one submission, so the same item repeated in it
  // is a real quantity (e.g. 4-6 Basic Gift Boxes in a GBMC) and counts toward pool min/max.
  rawDrops.map((drop) => {
    if (isAuthoritativeDrop(drop)) return;
    if (!evidence.acceptedItemIds.has(drop.item_iid)) return;

    if (drop.notes?.toLowerCase().includes(GRAM_OPTION_NOTE)) return;

    openingSet[drop.opening_id] = [...(openingSet[drop.opening_id] ?? []), drop.item_iid];
  });

  const openingCount = Object.keys(openingSet).length;
  let activePoolOpenings = openingCount;

  // LE that takes the place of a regular drop belongs to the same pool, not to a separate LE one
  const hasCategoryNotes = drops.some((drop) =>
    (drop.notes?.toLowerCase().split(',') ?? []).some(
      (note) => note !== 'le' && isCategoryNote(note)
    )
  );
  const leReplacesSlot =
    !isNoUnknown &&
    !hasCategoryNotes &&
    doesLeReplaceSlot(
      drops.filter(
        (drop) =>
          !isAuthoritativeDrop(drop) && !drop.notes?.toLowerCase().includes(GRAM_OPTION_NOTE)
      )
    );

  const authoritativeItems: number[] = [];
  let isChoice = false;
  let isZoneCat = false;
  let isGram = false;

  const hasGramInName = !!item?.name.toLowerCase().split(' ').includes('gram');
  const hasGBCInName = !!item?.name.toLowerCase().includes('gift box mystery capsule');

  // read before the loop below rewrites the notes of LE rows
  const gramOptionRows = rawDrops.filter(isGramOptionRow);
  const offerStats = gramOptionRows.length ? await getGramOfferStats(gramOptionRows) : null;

  drops
    .sort((a, b) => (a.notes?.length ?? 0) - (b.notes?.length ?? 0))
    .map((drop) => {
      allItemIds.add(drop.item_iid);
      const dropData: ItemDrop = {
        item_iid: drop.item_iid,
        dropRate: dropsData[drop.item_iid]?.dropRate ?? 0,
        notes: drop.notes,
        isLE: dropsData[drop.item_iid]?.isLE || drop.limitedEdition,
        pool: dropsData[drop.item_iid]?.pool ?? null,
      };

      // gram options were only offered, not received
      if (!drop.isManual && !isGramOptionRow(drop)) dropData.dropRate += 1;

      const pool = drop.prizePool?.toLowerCase();
      if (pool) {
        if (pool.includes('gram')) isGram = true;
        if (pool.split('-').includes('le')) dropData.isLE = true;
        // category pools (e.g. from the capsule contents sync) are a choice, like category notes
        if (catTypeZone.includes(pool)) isChoice = true;

        if (!prizePools[pool]) {
          prizePools[pool] = {
            name: pool,
            isChance: pool.includes('chance'),
            items: [],
            openings: 0,
            maxDrop: 0,
            minDrop: 0,
            totalDrops: 0,
            isLE: pool.split('-').includes('le'),
          };
        }

        // duplicated manual rows must not count the same item twice
        if (!prizePools[pool].items.includes(drop.item_iid))
          prizePools[pool].items.push(drop.item_iid);
        if (isAuthoritativeDrop(drop)) authoritativeItems.push(drop.item_iid);
        dropData.pool = pool;
      }

      if (dropData.isLE) drop.notes = 'LE';

      const notesList = drop.notes?.toLowerCase().split(',') ?? [];
      notesList.map((note) => {
        let val = 1;

        if (notesList.length === 1) val = 10;
        if (isCategoryNote(note)) {
          if (note === 'le' && leReplacesSlot && !drop.prizePool) return;
          if (note !== 'le') isChoice = true;
          if (catTypeZone.includes(note)) isZoneCat = true;

          if (!poolsData[drop.item_iid]) poolsData[drop.item_iid] = {};

          // there's a better place to do this, but it's a quick fix
          if (notesList.length === 2) {
            const opening = openingSet[drop.opening_id];
            const otherItem = opening.find((a) => a !== drop.item_iid);

            if (otherItem && poolsData[otherItem]) {
              const maxNoteVal = Math.max(...Object.values(poolsData[otherItem]));
              if (maxNoteVal >= 10 && poolsData[otherItem][note] < maxNoteVal) val = 10;
            }
          }

          poolsData[drop.item_iid][note] = poolsData[drop.item_iid][note]
            ? poolsData[drop.item_iid][note] + val
            : val;
        }
      });

      if (
        hasGramInName &&
        (notesList.includes(GRAM_OPTION_NOTE) || notesList.includes(GRAM_CHOICE_NOTE))
      )
        isGram = true;

      dropsData[drop.item_iid] = dropData;
    });

  const openableData: ItemOpenable = {
    openings: Object.values(openingSet).length,
    pools: prizePools,
    notes: null,
    drops: {},
    hasLE: false,
    isGBC: false,
    minDrop: 0,
    maxDrop: 0,
    isChoice: isChoice,
    isGram: isGram,
  };

  // Without manual pools, options offered in only some openings are treated as the gram's LE.
  // Weak business rule: grams have usually been "X regular items + 1 rotating LE", but Neopets
  // may change that, so a rare option isn't guaranteed to be an LE. Revisit if grams change.
  const hasManualPools = drops.some((drop) => !!drop.prizePool);
  const rotatingItems =
    isGram && offerStats && !hasManualPools
      ? getRotatingOptions(Array.from(new Set(gramOptionRows.map((a) => a.item_iid))), offerStats)
      : new Set<number>();

  const zoneData = isZoneCat
    ? await prisma.wearableData.findMany({
        where: {
          item_iid: {
            in: Array.from(allItemIds),
          },
          isCanonical: true,
        },
      })
    : [];

  Object.values(dropsData)
    .filter((a) => evidence.acceptedItemIds.has(a.item_iid))
    .map((drop) => {
      if (authoritativeItems.includes(drop.item_iid)) return;

      const sortedCats = Object.entries(poolsData[drop.item_iid] ?? {})
        .filter((a) => !!a[0] && !!a[1])
        .sort((a, b) => b[1] - a[1]);

      let moreCommonCat = 'unknown';

      if (sortedCats.length > 0)
        moreCommonCat = sortedCats[0]?.[1] <= sortedCats[1]?.[1] ? 'unknown' : sortedCats[0][0];

      if (moreCommonCat === 'unknown' && isZoneCat) {
        const zone = zoneData.find((a) => a.item_iid === drop.item_iid);
        if (zone) moreCommonCat = zoneToCat(zone);
      }

      if (hasGBCInName && moreCommonCat === 'unknown' && giftBoxes.includes(drop.item_iid))
        moreCommonCat = 'giftbox';

      if (rotatingItems.has(drop.item_iid)) {
        moreCommonCat = 'le';
        drop.isLE = true;
      }

      if (hideUnknown && moreCommonCat === 'unknown') return;

      if (!prizePools[moreCommonCat])
        prizePools[moreCommonCat] = {
          name: moreCommonCat,
          items: [],
          isChance: false,
          openings: 0,
          maxDrop: 0,
          minDrop: 0,
          totalDrops: 0,
          isLE: moreCommonCat.toLowerCase() === 'le',
        };

      prizePools[moreCommonCat].items.push(drop.item_iid);
      drop.pool = moreCommonCat;
      dropsData[drop.item_iid] = drop;
    });

  if (prizePools.le && rotatingItems.size) prizePools.le.isChance = true;

  let openingMinMax = {
    min: { val: 1000, repeat: 0, prev: 0, prevRepeat: 0 },
    max: { val: 0, repeat: 0, prev: 0, prevRepeat: 0 },
  };

  const ignoreItems = Object.values(dropsData)
    .filter((a) => !evidence.acceptedItemIds.has(a.item_iid))
    .map((a) => a.item_iid);

  Object.values(prizePools).map((pool) => {
    let minMax = {
      min: { val: 1000, repeat: 0, prev: 0, prevRepeat: 0 },
      max: { val: 0, repeat: 0, prev: 0, prevRepeat: 0 },
    };

    Object.entries(openingSet).map(([id, opening]) => {
      let drops = 0;
      for (const item of opening) {
        if (ignoreItems.includes(item)) continue;
        if (pool.items.includes(item)) drops++;
      }

      openingMinMax = getMinMax(
        opening.filter((x) => !ignoreItems.includes(x)).length,
        openingMinMax
      );

      if (drops === 0) return;

      pool.openings++;
      pool.totalDrops += drops;
      confirmedDrops.add(id);

      minMax = getMinMax(drops, minMax);
    });

    if (!isGram) {
      pool.minDrop =
        minMax.min.repeat > 1 || !minMax.min.prevRepeat ? minMax.min.val : minMax.min.prev;
      pool.maxDrop =
        minMax.max.repeat > 1 || !minMax.max.prevRepeat ? minMax.max.val : minMax.max.prev;

      if (pool.minDrop === 1000) pool.minDrop = 0;
    }

    const manualMinMax = pool.name.match(/\d+-\d+/);
    if (manualMinMax) {
      const [min, max] = manualMinMax[0].split('-');
      pool.minDrop = Number(min);
      pool.maxDrop = Number(max);
    }

    if (pool.name === ALL_ITEMS_POOL) {
      pool.minDrop = pool.items.length;
      pool.maxDrop = pool.items.length;
    }

    if (pool.isLE) openableData.hasLE = true;
  });

  activePoolOpenings = Object.values(prizePools)
    .filter((p) => !p.name.includes('old-'))
    .reduce((a, b) => a + b.openings, 0);

  activePoolOpenings = Math.min(activePoolOpenings, openingCount);

  Object.values(prizePools).map((pool) => {
    if (
      !pool.isChance &&
      pool.name !== ALL_ITEMS_POOL &&
      pool.openings / activePoolOpenings <= 0.9 &&
      (!openableData.isChoice || pool.name === 'le')
    )
      pool.isChance = true;
  });

  // The capsule contents API lists LE bonus items in their own tiers, each with a percentage,
  // so they are a chance at one bonus per opening. Without community openings the ratio above
  // can't tell, and the LE pool would read as a guaranteed drop of 0 items.
  const syncBonusIds = new Set(
    rawDrops
      .filter(
        (drop) =>
          drop.opening_id === CAPSULE_CONTENTS_SYNC_OPENING_ID &&
          drop.limitedEdition &&
          !drop.prizePool
      )
      .map((drop) => drop.item_iid)
  );
  const lePool = prizePools.le;
  if (lePool && lePool.items.some((id) => syncBonusIds.has(id))) {
    lePool.isChance = true;
    if (!lePool.openings) {
      lePool.minDrop = 1;
      lePool.maxDrop = 1;
    }
  }

  openableData.minDrop =
    openingMinMax.min.repeat > 1 || !openingMinMax.min.prevRepeat
      ? openingMinMax.min.val
      : openingMinMax.min.prev;
  openableData.maxDrop =
    openingMinMax.max.repeat > 1 || !openingMinMax.max.prevRepeat
      ? openingMinMax.max.val
      : openingMinMax.max.prev;

  if (openableData.minDrop === 1000) openableData.minDrop = 0;

  if (isGram) {
    openableData.minDrop = 1;
    openableData.maxDrop = 1;
    Object.keys(openableData.pools).map((pool) => {
      openableData.pools[pool].minDrop = 1;
      openableData.pools[pool].maxDrop = 1;
    });
  }

  // a gram's chance is how often the pool is offered, not how often it was picked
  if (isGram && offerStats) {
    Object.values(prizePools).forEach((pool) => {
      if (pool.isLE) pool.offerChance = getOfferChance(pool.items, offerStats);
    });
  }

  Object.values(dropsData)
    .filter((a) => evidence.acceptedItemIds.has(a.item_iid))
    .map((drop) => {
      const pool = prizePools[drop.pool ?? 'unknown'];
      if (!pool) return;
      const itemDropCount =
        pool.totalDrops -
        Object.values(dropsData)
          .filter((a) => a.pool === pool.name && a.dropRate / pool.openings >= 1)
          .reduce((a, b) => a + b.dropRate, 0);

      if (drop.isLE) {
        drop.notes = 'LE';
        openableData.hasLE = true;
      }

      let dropRate = isGram ? 0 : (drop.dropRate / itemDropCount) * 100;

      if (drop.dropRate / pool.openings >= 1 && !isGram) {
        if ([65354, 17434, 860].includes(drop.item_iid)) openableData.isGBC = true;
        dropRate = 100;
      }

      openableData.drops[drop.item_iid] = {
        ...drop,
        dropRate: dropRate,
      };
    });

  openableData.openings = confirmedDrops.size;

  if (!Object.keys(openableData.drops).length) return null;

  return openableData;
};

const getGramOfferStats = async (optionRows: OpenableItems[]) => {
  const items = await prisma.items.findMany({
    where: { internal_id: { in: Array.from(new Set(optionRows.map((row) => row.item_iid))) } },
    select: { internal_id: true, addedAt: true },
  });

  return buildGramOfferStats(optionRows, new Map(items.map((a) => [a.internal_id, a.addedAt])));
};

type ParentOpenableItem = OpenableItems & {
  parent_flags: string | null;
  parent_name: string;
};

const isKnownParentDrop = (drop: ParentOpenableItem) => {
  if (isAuthoritativeDrop(drop)) return true;
  if (!drop.parent_flags?.includes('no-unknown')) return true;
  if (drop.prizePool || drop.limitedEdition) return true;

  const notesList = drop.notes?.toLowerCase().split(',') ?? [];
  const hasKnownNote = notesList.some(
    (note) => catType.includes(note) || !!note.match(/cat\d+y\d+/gim) || !!note.match(/cat\d+/gim)
  );

  if (hasKnownNote) return true;

  const hasGBCInName = drop.parent_name.toLowerCase().includes('gift box mystery capsule');
  if (hasGBCInName && giftBoxes.includes(drop.item_iid)) return true;

  return false;
};

export const getItemParent = async (item_iid: number, itemLimit?: number) => {
  const drops = await prisma.$queryRaw<ParentOpenableItem[]>`
    SELECT t0.*
      , j2.flags AS parent_flags
      , j2.name AS parent_name
    FROM (
        SELECT *
        FROM OpenableItems
        WHERE item_iid = ${item_iid}

        UNION

        SELECT t0.*
        FROM OpenableItems t0
        JOIN Items j1 ON j1.internal_id = t0.item_iid
        WHERE j1.canonical_id = ${item_iid}
    ) AS t0
    JOIN Items j2 ON j2.internal_id = t0.parent_iid
    WHERE j2.canOpen != 'false';
  `;

  const eligibleDrops = drops.filter(
    (drop) =>
      drop.parent_iid &&
      !SKIP_ITEMS.includes(drop.parent_iid) &&
      !SKIP_ITEMS.includes(drop.item_iid)
  );

  const candidateParentIds = Array.from(
    new Set(eligibleDrops.map((drop) => drop.parent_iid as number))
  );

  // Most items come from no openable: skip the parent lookups (Prisma still sends `WHERE 1=0`).
  if (candidateParentIds.length === 0) {
    return { parents_iid: [] as number[], itemData: [] as ItemData[] };
  }

  const matchingItemIds = new Set(eligibleDrops.map((drop) => drop.item_iid));

  const [parentItems, evidenceByParent] = await Promise.all([
    prisma.items.findMany({
      where: {
        internal_id: {
          in: candidateParentIds,
        },
      },
      select: {
        internal_id: true,
        name: true,
        flags: true,
        isNC: true,
        canOpen: true,
        canPlay: true,
        canEat: true,
        canRead: true,
      },
    }),
    loadParentEvidenceCounts(candidateParentIds, Array.from(matchingItemIds)),
  ]);

  const parentsArray = parentItems
    .filter((parent) => {
      const evidence = evidenceByParent.get(parent.internal_id);
      if (!evidence || !isDropAcceptedFromCounts(parent, evidence)) return false;

      return eligibleDrops
        .filter(
          (drop) => drop.parent_iid === parent.internal_id && matchingItemIds.has(drop.item_iid)
        )
        .some((drop) =>
          isKnownParentDrop({
            ...drop,
            parent_flags: parent.flags,
            parent_name: parent.name,
          })
        );
    })
    .map((parent) => parent.internal_id);

  const itemDataRaw = await getManyItems({
    id: parentsArray.map((a) => a.toString()),
  });

  const itemData = Object.values(itemDataRaw).sort(
    (a, b) => (b.item_id ?? b.internal_id) - (a.item_id ?? a.internal_id)
  );

  return {
    parents_iid: parentsArray,
    itemData: itemLimit !== undefined ? itemData.slice(0, itemLimit) : itemData,
  };
};

/**
 * Evidence of the item (any of `itemIds`: the item and its canonical variants, counted as one)
 * in each parent, counted in SQL with the rules of `evaluateDropEvidence`: community openings
 * leave out trusted and gram-option rows, and an opening counts once. Loading every row of the
 * parents instead read ~100k rows per call for items found in many openables (NC wearables in
 * capsules, codestones in many false parents) to keep a handful of parents.
 */
async function loadParentEvidenceCounts(
  parentIds: number[],
  itemIds: number[]
): Promise<Map<number, DropEvidenceCounts>> {
  const trusted = Prisma.join([...AUTHORITATIVE_OPENING_IDS]);
  const isItem = Prisma.sql`item_iid IN (${Prisma.join(itemIds)})`;
  // Trusted ids are compared as bytes, like `isAuthoritativeDrop` (the column's collation ignores
  // case and trailing spaces).
  const isTrusted = Prisma.sql`CAST(opening_id AS BINARY) IN (${trusted})`;
  const isCommunity = Prisma.sql`NOT ${isTrusted}
    AND NOT COALESCE(LOWER(notes) LIKE ${`%${GRAM_OPTION_NOTE}%`}, 0)`;

  // One row per opening first, then per parent. Grouping by `opening_id` as is lets the
  // `(parent_iid, opening_id, item_iid, notes)` index give the openings in order, without a
  // temporary table (~2.5x faster than grouping by its bytes). Under the collation, ids that differ
  // only in case or trailing spaces would count as one opening: none do (lowercase hex ids).
  const rows = await prisma.$queryRaw<
    { parent_iid: number; openingCount: unknown; support: unknown; authoritative: unknown }[]
  >`
    SELECT parent_iid,
      SUM(community) AS openingCount,
      SUM(communityItem) AS support,
      MAX(trustedItem) AS authoritative
    FROM (
      SELECT parent_iid,
        MAX(${isCommunity}) AS community,
        MAX(${isCommunity} AND ${isItem}) AS communityItem,
        MAX(${isTrusted} AND ${isItem}) AS trustedItem
      FROM OpenableItems
      WHERE parent_iid IN (${Prisma.join(parentIds)})
      GROUP BY parent_iid, opening_id
    ) AS openings
    GROUP BY parent_iid
  `;

  return new Map(
    rows.map((row) => [
      Number(row.parent_iid),
      {
        openingCount: Number(row.openingCount),
        support: Number(row.support),
        authoritative: Number(row.authoritative) === 1,
      },
    ])
  );
}

type MinMax = {
  min: { val: number; repeat: number; prev: number; prevRepeat: number };
  max: { val: number; repeat: number; prev: number; prevRepeat: number };
};

const getMinMax = (drops: number, minMax: MinMax) => {
  if (drops < minMax.min.val) {
    minMax.min.prev = minMax.min.val;
    minMax.min.prevRepeat = minMax.min.repeat;
    minMax.min.val = drops;
    minMax.min.repeat = 1;
  } else if (drops === minMax.min.val) {
    minMax.min.repeat++;
  }

  if (drops === minMax.min.prev) {
    minMax.min.prevRepeat++;
  }

  if (drops > minMax.max.val) {
    minMax.max.prev = minMax.max.val;
    minMax.max.prevRepeat = minMax.max.repeat;
    minMax.max.val = drops;
    minMax.max.repeat = 1;
  } else if (drops === minMax.max.val) {
    minMax.max.repeat++;
  }

  if (drops === minMax.max.prev) {
    minMax.max.prevRepeat++;
  }

  return minMax;
};

const zoneToCat = (data: WearableData) => {
  const clothes = ['shirtdress', 'jacket', 'trousers'];
  const trinkets = [
    'background',
    'foreground',
    'backgrounditem',
    'music',
    'soundeffects',
    'higherforegrounditem',
    'lowerforegrounditem',
    'thoughtbubble',
  ];

  if (clothes.includes(data.zone_plain_label)) return 'clothing';
  if (trinkets.includes(data.zone_plain_label)) return 'trinkets';
  return 'accessories';
};
