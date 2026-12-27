/* eslint-disable no-console */
/**
 * Read-only dev-seed fixture exporter.
 *
 * Selects a compact, stratified catalog slice (~180–250 real items + related catalog tables)
 * with strict column whitelists and zero personal data (never queries Users, Trades, NCTrade,
 * Feedbacks, ActionLogs, PriceProcess2, RestockSession, DataCollecting, apiKeys, etc.).
 *
 * Usage:
 *   yarn seed:export                      # writes prisma/fixtures/dev-seed.json.gz
 *   yarn seed:export --dry-run            # runs queries & PII checks without writing
 *   yarn seed:export --out ./custom.json.gz
 */

import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { PrismaClient } from '../prisma/generated/client.js';
import { createPrismaAdapter } from '../utils/mariadbAdapter.js';
import {
  assertNoForbiddenKeys,
  DEV_SEED_SCHEMA_VERSION,
  SYSTEM_USER_ID,
  type DevSeedFixture,
  type SeedItemPriceRow,
} from '../prisma/fixtures/devSeedTypes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = resolve(__dirname, '../prisma/fixtures/dev-seed.json.gz');

const MAX_PRICES_PER_ITEM = 10;
const MAX_ITEMS_PER_LIST = 20;
const MAX_DROPS_PER_OPENABLE = 40;

function parseArgs(argv: string[]) {
  let outPath = DEFAULT_OUT;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--out' && argv[i + 1]) {
      outPath = resolve(process.cwd(), argv[++i]);
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: yarn seed:export [--dry-run] [--out <path>]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { outPath, dryRun };
}

const toIso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

async function exportDevSeed(): Promise<DevSeedFixture> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error('DATABASE_URL is not set');

  const adapter = createPrismaAdapter(dbUrl, { statementTimeout: 60 });
  const prisma = new PrismaClient({ adapter } as any);

  try {
    const itemIds = new Set<number>();
    const addIds = (ids: Array<number | null | undefined>) => {
      for (const id of ids) {
        if (typeof id === 'number' && Number.isFinite(id)) itemIds.add(id);
      }
    };

    console.log('Selecting stratified catalog slice (read-only)...');

    // 1. Cheap NP priced items + latest prices for Home "Latest Prices"
    const cheapLatestPrices = await prisma.itemPrices.findMany({
      where: {
        isLatest: true,
        item_iid: { not: null },
        price: { gt: 0, lt: 100_000 },
      },
      orderBy: { addedAt: 'desc' },
      take: 25,
      select: { item_iid: true },
    });
    addIds(cheapLatestPrices.map((r) => r.item_iid));

    // 2. Expensive & inflated NP items
    const expensivePrices = await prisma.itemPrices.findMany({
      where: {
        isLatest: true,
        item_iid: { not: null },
        price: { gte: 100_000 },
      },
      orderBy: { addedAt: 'desc' },
      take: 10,
      select: { item_iid: true },
    });
    const inflatedPrices = await prisma.itemPrices.findMany({
      where: {
        isLatest: true,
        item_iid: { not: null },
        noInflation_id: { not: null },
      },
      orderBy: { addedAt: 'desc' },
      take: 5,
      select: { item_iid: true },
    });
    addIds(expensivePrices.map((r) => r.item_iid));
    addIds(inflatedPrices.map((r) => r.item_iid));

    // 3. Recent discoveries, retired, special & no-trade items
    const [latestItems, retiredItems, noTradeItems] = await Promise.all([
      prisma.items.findMany({
        where: { canonical_id: null },
        orderBy: { addedAt: 'desc' },
        take: 12,
        select: { internal_id: true },
      }),
      prisma.items.findMany({
        where: { rarity: 180, canonical_id: null },
        orderBy: { internal_id: 'desc' },
        take: 6,
        select: { internal_id: true },
      }),
      prisma.items.findMany({
        where: { status: 'no trade', canonical_id: null },
        orderBy: { internal_id: 'desc' },
        take: 6,
        select: { internal_id: true },
      }),
    ]);
    addIds(latestItems.map((r) => r.internal_id));
    addIds(retiredItems.map((r) => r.internal_id));
    addIds(noTradeItems.map((r) => r.internal_id));

    // 4. Active NC Mall items (regular + leaving soon + discounted)
    const [mallActive, mallLeaving, mallDiscounted] = await Promise.all([
      prisma.ncMallData.findMany({
        where: { active: true },
        orderBy: { addedAt: 'desc' },
        take: 12,
        select: { item_iid: true },
      }),
      prisma.ncMallData.findMany({
        where: { active: true, saleEnd: { not: null } },
        orderBy: { saleEnd: 'desc' },
        take: 8,
        select: { item_iid: true },
      }),
      prisma.ncMallData.findMany({
        where: { active: true, discountPrice: { not: null } },
        orderBy: { addedAt: 'desc' },
        take: 5,
        select: { item_iid: true },
      }),
    ]);
    addIds(mallActive.map((r) => r.item_iid));
    addIds(mallLeaving.map((r) => r.item_iid));
    addIds(mallDiscounted.map((r) => r.item_iid));

    // 5. NC Wearables with ncValues / OwlsPrice
    const [ncValRows, owlsRows] = await Promise.all([
      prisma.ncValues.findMany({
        where: { isLatest: true },
        orderBy: { addedAt: 'desc' },
        take: 10,
        select: { item_iid: true },
      }),
      prisma.owlsPrice.findMany({
        where: { isLatest: true },
        orderBy: { pricedAt: 'desc' },
        take: 8,
        select: { item_iid: true },
      }),
    ]);
    addIds(ncValRows.map((r) => r.item_iid));
    addIds(owlsRows.map((r) => r.item_iid));

    // 6. Items with ItemEffect & bdEffects
    const [effectRows, bdRows] = await Promise.all([
      prisma.itemEffect.findMany({
        orderBy: { internal_id: 'desc' },
        take: 12,
        select: { item_iid: true },
      }),
      prisma.bdEffects.findMany({
        orderBy: { internal_id: 'desc' },
        take: 8,
        select: { item_iid: true },
      }),
    ]);
    addIds(effectRows.map((r) => r.item_iid));
    addIds(bdRows.map((r) => r.item_iid));

    // 7. Restock shop items across a few common categories (rarity 1..99)
    const restockItems = await prisma.items.findMany({
      where: {
        type: 'np',
        rarity: { gte: 1, lte: 99 },
        category: { in: ['Food', 'Book', 'Toy', 'Magic', 'Stamp'] },
        canonical_id: null,
      },
      orderBy: { rarity: 'desc' },
      take: 25,
      select: { internal_id: true },
    });
    addIds(restockItems.map((r) => r.internal_id));

    // 8. Openables (2–3 parents + their drops)
    const openableParents = await prisma.items.findMany({
      where: { canOpen: 'true', canonical_id: null },
      orderBy: { addedAt: 'desc' },
      take: 3,
      select: { internal_id: true },
    });
    const selectedOpenableParentIds = openableParents.map((r) => r.internal_id);
    addIds(selectedOpenableParentIds);

    const openableDropsRaw = (
      await Promise.all(
        selectedOpenableParentIds.map((parentId) =>
          prisma.openableItems.findMany({
            where: { parent_iid: parentId },
            orderBy: { internal_id: 'desc' },
            take: MAX_DROPS_PER_OPENABLE,
            select: {
              internal_id: true,
              opening_id: true,
              item_iid: true,
              parent_iid: true,
              notes: true,
              limitedEdition: true,
              addedAt: true,
              isManual: true,
              prizePool: true,
            },
          })
        )
      )
    ).flat();
    addIds(openableDropsRaw.map((r) => r.item_iid));

    // 9. Recipes (Cooking Pot) + result & ingredients
    const recipesRaw = await prisma.itemRecipes.findMany({
      orderBy: { internal_id: 'desc' },
      take: 4,
      select: {
        internal_id: true,
        result_iid: true,
        type: true,
        ingredients: {
          select: {
            internal_id: true,
            item_iid: true,
            recipe_id: true,
          },
        },
      },
    });
    addIds(recipesRaw.map((r) => r.result_iid));
    addIds(recipesRaw.flatMap((r) => r.ingredients.map((i) => i.item_iid)));

    // 10. Manual price markers (up to 2 markers + up to 8 linked items)
    const markersRaw = await prisma.manualPriceMarker.findMany({
      orderBy: { startAt: 'desc' },
      take: 2,
      select: {
        internal_id: true,
        badgeText: true,
        title: true,
        description: true,
        color: true,
        startAt: true,
        endAt: true,
        isPoint: true,
        createdAt: true,
        updatedAt: true,
        items: {
          take: 4,
          select: {
            internal_id: true,
            marker_id: true,
            item_iid: true,
          },
        },
      },
    });
    addIds(markersRaw.flatMap((m) => m.items.map((i) => i.item_iid)));

    // 11. Official UserLists (stamp album with avatar, list with contexts, dynamic list, recent)
    const [stampAlbumLists, contextLists, dynamicLists, recentOfficialLists] = await Promise.all([
      prisma.userList.findMany({
        where: {
          official: true,
          visibility: 'public',
          official_tag: { contains: 'stamps' },
          avatarSolutions: { some: {} },
        },
        orderBy: { updatedAt: 'desc' },
        take: 1,
        select: { internal_id: true },
      }),
      prisma.userList.findMany({
        where: {
          official: true,
          visibility: 'public',
          contexts: { some: {} },
        },
        orderBy: { updatedAt: 'desc' },
        take: 1,
        select: { internal_id: true },
      }),
      prisma.userList.findMany({
        where: {
          official: true,
          visibility: 'public',
          dynamicType: { not: null },
        },
        orderBy: { updatedAt: 'desc' },
        take: 1,
        select: { internal_id: true },
      }),
      prisma.userList.findMany({
        where: {
          official: true,
          visibility: 'public',
        },
        orderBy: { updatedAt: 'desc' },
        take: 2,
        select: { internal_id: true },
      }),
    ]);

    const selectedListIds = Array.from(
      new Set([
        ...stampAlbumLists.map((l) => l.internal_id),
        ...contextLists.map((l) => l.internal_id),
        ...dynamicLists.map((l) => l.internal_id),
        ...recentOfficialLists.map((l) => l.internal_id),
      ])
    ).slice(0, 5);

    const listItemsRaw = (
      await Promise.all(
        selectedListIds.map((listId) =>
          prisma.listItems.findMany({
            where: { list_id: listId },
            orderBy: [{ order: 'asc' }, { internal_id: 'asc' }],
            take: MAX_ITEMS_PER_LIST,
            select: {
              internal_id: true,
              list_id: true,
              item_iid: true,
              addedAt: true,
              updatedAt: true,
              capValue: true,
              amount: true,
              imported: true,
              order: true,
              isHighlight: true,
              isHidden: true,
              seriesStart: true,
              seriesEnd: true,
            },
          })
        )
      )
    ).flat();
    addIds(listItemsRaw.map((r) => r.item_iid));

    // 12. PetStyles (up to 10) & PetpetColors (up to 15)
    const [petStylesRaw, petpetColorsRaw] = await Promise.all([
      prisma.petStyle.findMany({
        orderBy: { addedAt: 'desc' },
        take: 10,
        select: {
          internal_id: true,
          item_iid: true,
          item_id: true,
          species_id: true,
          series: true,
          color_id: true,
          isPrismatic: true,
          prismaticVariant: true,
          needsReview: true,
          addedAt: true,
          updatedAt: true,
          availability: {
            select: {
              internal_id: true,
              style_id: true,
              availableBegin: true,
              availableEnd: true,
              active: true,
              addedAt: true,
              updatedAt: true,
            },
          },
        },
      }),
      prisma.petpetColors.findMany({
        orderBy: { internal_id: 'desc' },
        take: 15,
        select: {
          internal_id: true,
          color_id: true,
          petpet_id: true,
          item_iid: true,
          isUnpaintable: true,
          isCanonical: true,
        },
      }),
    ]);
    addIds(petStylesRaw.map((r) => r.item_iid));
    addIds(petpetColorsRaw.map((r) => r.item_iid));

    // Fetch Items + close canonical_id self-references
    const initialIds = Array.from(itemIds);
    const initialItems = await prisma.items.findMany({
      where: { internal_id: { in: initialIds } },
      select: { canonical_id: true },
    });
    addIds(initialItems.map((r) => r.canonical_id));

    const allItemIds = Array.from(itemIds).sort((a, b) => a - b);

    const itemsRaw = await prisma.items.findMany({
      where: { internal_id: { in: allItemIds } },
      orderBy: { internal_id: 'asc' },
      select: {
        internal_id: true,
        item_id: true,
        name: true,
        description: true,
        image: true,
        image_id: true,
        category: true,
        rarity: true,
        weight: true,
        type: true,
        est_val: true,
        specialType: true,
        releaseDate: true,
        retiredDate: true,
        status: true,
        comment: true,
        slug: true,
        addedAt: true,
        updatedAt: true,
        isNC: true,
        isWearable: true,
        isNeohome: true,
        isBD: true,
        canRead: true,
        canEat: true,
        canPlay: true,
        canOpen: true,
        imgCacheOverride: true,
        flags: true,
        canonical_id: true,
      },
    });

    const validItemIds = new Set(itemsRaw.map((i) => i.internal_id));
    const imageIds = Array.from(
      new Set(itemsRaw.map((i) => i.image_id).filter((id): id is string => Boolean(id)))
    );

    console.log(
      `Selected ${itemsRaw.length} items (${imageIds.length} unique images). Fetching related catalog data...`
    );

    const [
      itemColorRaw,
      allPricesRaw,
      saleStatsRaw,
      lastSeenRaw,
      itemEffectRaw,
      bdEffectsRaw,
      wearableDataRaw,
      ncMallDataRaw,
      ncValuesRaw,
      owlsPriceRaw,
      userListRaw,
      listContextRaw,
      avatarSolutionRaw,
      petColorRaw,
      colorSpeciesRaw,
      petpetSpeciesRaw,
      petpetColorCatalogRaw,
    ] = await Promise.all([
      imageIds.length
        ? prisma.itemColor.findMany({
            where: { image_id: { in: imageIds } },
            select: {
              internal_id: true,
              image_id: true,
              image: true,
              lab_l: true,
              lab_a: true,
              lab_b: true,
              hsv_h: true,
              hsv_s: true,
              hsv_v: true,
              rgb_r: true,
              rgb_g: true,
              rgb_b: true,
              hex: true,
              type: true,
              population: true,
              isMaxPopulation: true,
              lab_cell: true,
            },
          })
        : [],
      prisma.itemPrices.findMany({
        where: { item_iid: { in: allItemIds } },
        orderBy: [{ isLatest: 'desc' }, { addedAt: 'desc' }, { internal_id: 'desc' }],
        select: {
          internal_id: true,
          price: true,
          newPrice: true,
          addedAt: true,
          processedAt: true,
          isLatest: true,
          manual_check: true,
          noInflation_id: true,
          item_iid: true,
          priceContext: true,
        },
      }),
      prisma.saleStats.findMany({
        where: { item_iid: { in: allItemIds }, isLatest: true },
        select: {
          internal_id: true,
          item_iid: true,
          stats: true,
          totalItems: true,
          totalSold: true,
          daysPeriod: true,
          isLatest: true,
          addedAt: true,
          checkedAt: true,
        },
      }),
      prisma.lastSeen.findMany({
        where: { item_iid: { in: allItemIds } },
        select: {
          internal_id: true,
          item_iid: true,
          type: true,
          lastSeen: true,
        },
      }),
      prisma.itemEffect.findMany({
        where: { item_iid: { in: allItemIds } },
        select: {
          internal_id: true,
          item_iid: true,
          type: true,
          name: true,
          species: true,
          minVal: true,
          maxVal: true,
          strVal: true,
          text: true,
          isChance: true,
          speciesTarget: true,
          colorTarget: true,
          addedAt: true,
          updatedAt: true,
        },
      }),
      prisma.bdEffects.findMany({
        where: { item_iid: { in: allItemIds } },
        select: {
          internal_id: true,
          item_iid: true,
          type: true,
          value: true,
        },
      }),
      prisma.wearableData.findMany({
        where: { item_iid: { in: allItemIds } },
        select: {
          internal_id: true,
          item_iid: true,
          item_id: true,
          zone_label: true,
          zone_plain_label: true,
          species_name: true,
          isCanonical: true,
        },
      }),
      prisma.ncMallData.findMany({
        where: { item_iid: { in: allItemIds } },
        select: {
          internal_id: true,
          item_iid: true,
          item_id: true,
          price: true,
          saleBegin: true,
          saleEnd: true,
          discountBegin: true,
          discountEnd: true,
          discountPrice: true,
          active: true,
          addedAt: true,
          updatedAt: true,
        },
      }),
      prisma.ncValues.findMany({
        where: { item_iid: { in: allItemIds }, isLatest: true },
        select: {
          value_id: true,
          item_iid: true,
          valueRange: true,
          minValue: true,
          maxValue: true,
          addedAt: true,
          processedAt: true,
          lastChangeCheck: true,
          valueContext: true,
          isLatest: true,
        },
      }),
      prisma.owlsPrice.findMany({
        where: { item_iid: { in: allItemIds }, isLatest: true },
        select: {
          internal_id: true,
          value: true,
          valueMin: true,
          pricedAt: true,
          addedAt: true,
          lastChecked: true,
          item_iid: true,
          isLatest: true,
          isVolatile: true,
          source: true,
        },
      }),
      selectedListIds.length
        ? prisma.userList.findMany({
            where: { internal_id: { in: selectedListIds } },
            select: {
              internal_id: true,
              name: true,
              description: true,
              cover_url: true,
              official: true,
              createdAt: true,
              updatedAt: true,
              purpose: true,
              visibility: true,
              colorHex: true,
              sortBy: true,
              sortDir: true,
              order: true,
              dynamicQuery: true,
              dynamicType: true,
              lastSync: true,
              canBeLinked: true,
              official_tag: true,
              official_category: true,
              listUserTag: true,
              slug: true,
              seriesType: true,
              seriesStart: true,
              seriesEnd: true,
              visibleItemCount: true,
              highlight: true,
              highlightText: true,
              seo_title: true,
              seo_description: true,
              groupByContext: true,
            },
          })
        : [],
      selectedListIds.length
        ? prisma.listContext.findMany({
            where: { list_id: { in: selectedListIds } },
            select: {
              internal_id: true,
              list_id: true,
              badgeText: true,
              title: true,
              description: true,
              color: true,
              order: true,
              mode: true,
              createdAt: true,
              updatedAt: true,
            },
          })
        : [],
      selectedListIds.length
        ? prisma.avatarSolution.findMany({
            where: {
              OR: [{ list_id: { in: selectedListIds } }, { item_iid: { in: allItemIds } }],
            },
            take: 10,
            select: {
              internal_id: true,
              avy_id: true,
              name: true,
              image: true,
              releasedAt: true,
              updatedAt: true,
              list_id: true,
              item_iid: true,
              solution: true,
            },
          })
        : [],
      prisma.petColor.findMany({
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          fountainAvailable: true,
          labAvailable: true,
          addedAt: true,
        },
      }),
      prisma.colorSpecies.findMany({
        orderBy: { addedAt: 'desc' },
        take: 60,
        select: {
          internal_id: true,
          species_id: true,
          color_id: true,
          addedAt: true,
        },
      }),
      prisma.petpetSpecies.findMany({
        orderBy: { map_id: 'asc' },
        select: {
          internal_id: true,
          neo_id: true,
          map_id: true,
          name: true,
          addedAt: true,
          updatedAt: true,
        },
      }),
      prisma.petpetColorCatalog.findMany({
        orderBy: { map_id: 'asc' },
        select: {
          internal_id: true,
          neo_id: true,
          map_id: true,
          name: true,
          addedAt: true,
          updatedAt: true,
        },
      }),
    ]);

    // Cap ItemPrices to MAX_PRICES_PER_ITEM per item (keeping isLatest first)
    const pricesByItem = new Map<number, SeedItemPriceRow[]>();
    for (const p of allPricesRaw) {
      if (p.item_iid == null || !validItemIds.has(p.item_iid)) continue;
      const bucket = pricesByItem.get(p.item_iid) ?? [];
      if (bucket.length >= MAX_PRICES_PER_ITEM) continue;
      bucket.push({
        internal_id: p.internal_id,
        price: p.price.toString(),
        newPrice: p.newPrice ? p.newPrice.toString() : null,
        addedAt: p.addedAt.toISOString(),
        processedAt: toIso(p.processedAt),
        isLatest: p.isLatest,
        manual_check: p.manual_check,
        noInflation_id: p.noInflation_id,
        usedProcessIDs: '',
        item_iid: p.item_iid,
        priceContext: p.priceContext,
      });
      pricesByItem.set(p.item_iid, bucket);
    }

    const validListItemIds = new Set(
      listItemsRaw.filter((li) => validItemIds.has(li.item_iid)).map((li) => li.internal_id)
    );
    const validContextIds = new Set(listContextRaw.map((c) => c.internal_id));

    const listContextItemRaw =
      validListItemIds.size && validContextIds.size
        ? await prisma.listContextItem.findMany({
            where: {
              context_id: { in: Array.from(validContextIds) },
              listItem_id: { in: Array.from(validListItemIds) },
            },
            select: {
              internal_id: true,
              context_id: true,
              listItem_id: true,
            },
          })
        : [];

    const validListIds = new Set(userListRaw.map((l) => l.internal_id));
    const filteredListItems = listItemsRaw.filter(
      (r) => validListIds.has(r.list_id) && validItemIds.has(r.item_iid)
    );
    const visibleCountByList = new Map<number, number>();
    for (const li of filteredListItems) {
      if (!li.isHidden) {
        visibleCountByList.set(li.list_id, (visibleCountByList.get(li.list_id) ?? 0) + 1);
      }
    }

    const fixture: DevSeedFixture = {
      schemaVersion: DEV_SEED_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      tables: {
        items: itemsRaw.map((r) => ({
          ...r,
          canonical_id: r.canonical_id && validItemIds.has(r.canonical_id) ? r.canonical_id : null,
          releaseDate: toIso(r.releaseDate),
          retiredDate: toIso(r.retiredDate),
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        itemColor: itemColorRaw,
        itemPrices: Array.from(pricesByItem.values()).flat(),
        manualPriceMarker: markersRaw.map((m) => ({
          internal_id: m.internal_id,
          badgeText: m.badgeText,
          title: m.title,
          description: m.description,
          color: m.color,
          createdBy: SYSTEM_USER_ID,
          startAt: m.startAt.toISOString(),
          endAt: toIso(m.endAt),
          isPoint: m.isPoint,
          createdAt: m.createdAt.toISOString(),
          updatedAt: m.updatedAt.toISOString(),
        })),
        manualPriceMarkerItem: markersRaw
          .flatMap((m) => m.items)
          .filter((mi) => validItemIds.has(mi.item_iid)),
        saleStats: saleStatsRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          checkedAt: toIso(r.checkedAt),
        })),
        lastSeen: lastSeenRaw.map((r) => ({
          ...r,
          lastSeen: r.lastSeen.toISOString(),
        })),
        itemEffect: itemEffectRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        bdEffects: bdEffectsRaw,
        wearableData: wearableDataRaw,
        ncMallData: ncMallDataRaw.map((r) => ({
          ...r,
          saleBegin: toIso(r.saleBegin),
          saleEnd: toIso(r.saleEnd),
          discountBegin: toIso(r.discountBegin),
          discountEnd: toIso(r.discountEnd),
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        ncValues: ncValuesRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          processedAt: toIso(r.processedAt),
          lastChangeCheck: toIso(r.lastChangeCheck),
        })),
        owlsPrice: owlsPriceRaw.map((r) => ({
          ...r,
          pricedAt: r.pricedAt.toISOString(),
          addedAt: r.addedAt.toISOString(),
          lastChecked: r.lastChecked.toISOString(),
        })),
        openableItems: openableDropsRaw
          .filter(
            (r) =>
              validItemIds.has(r.item_iid) &&
              (r.parent_iid === null || validItemIds.has(r.parent_iid))
          )
          .map((r) => ({
            ...r,
            addedAt: r.addedAt.toISOString(),
          })),
        itemRecipes: recipesRaw
          .filter((r) => validItemIds.has(r.result_iid))
          .map((r) => ({
            internal_id: r.internal_id,
            result_iid: r.result_iid,
            type: r.type,
          })),
        itemIngredients: recipesRaw
          .filter((r) => validItemIds.has(r.result_iid))
          .flatMap((r) => r.ingredients)
          .filter((i) => validItemIds.has(i.item_iid)),
        userList: userListRaw.map((r) => ({
          ...r,
          user_id: SYSTEM_USER_ID,
          linkedListId: null,
          visibleItemCount: visibleCountByList.get(r.internal_id) ?? 0,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          lastSync: toIso(r.lastSync),
          seriesStart: toIso(r.seriesStart),
          seriesEnd: toIso(r.seriesEnd),
        })),
        listItems: filteredListItems.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          seriesStart: toIso(r.seriesStart),
          seriesEnd: toIso(r.seriesEnd),
        })),
        listContext: listContextRaw
          .filter((r) => validListIds.has(r.list_id))
          .map((r) => ({
            ...r,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
          })),
        listContextItem: listContextItemRaw,
        avatarSolution: avatarSolutionRaw.map((r) => ({
          ...r,
          list_id: r.list_id && validListIds.has(r.list_id) ? r.list_id : null,
          item_iid: r.item_iid && validItemIds.has(r.item_iid) ? r.item_iid : null,
          releasedAt: toIso(r.releasedAt),
          updatedAt: r.updatedAt.toISOString(),
        })),
        petColor: petColorRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
        })),
        colorSpecies: colorSpeciesRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
        })),
        petStyle: petStylesRaw
          .filter((r) => validItemIds.has(r.item_iid))
          .map((r) => ({
            internal_id: r.internal_id,
            item_iid: r.item_iid,
            item_id: r.item_id,
            species_id: r.species_id,
            series: r.series,
            color_id: r.color_id,
            isPrismatic: r.isPrismatic,
            prismaticVariant: r.prismaticVariant,
            needsReview: r.needsReview,
            addedAt: r.addedAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
          })),
        petStyleAvailability: petStylesRaw
          .filter((r) => validItemIds.has(r.item_iid))
          .flatMap((r) => r.availability)
          .map((a) => ({
            ...a,
            availableBegin: toIso(a.availableBegin),
            availableEnd: toIso(a.availableEnd),
            addedAt: a.addedAt.toISOString(),
            updatedAt: a.updatedAt.toISOString(),
          })),
        petpetSpecies: petpetSpeciesRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        petpetColorCatalog: petpetColorCatalogRaw.map((r) => ({
          ...r,
          addedAt: r.addedAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        petpetColors: petpetColorsRaw.filter((r) => validItemIds.has(r.item_iid)),
      },
    };

    // Fail hard if any forbidden PII key somehow leaked into the payload.
    assertNoForbiddenKeys(fixture);

    return fixture;
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const { outPath, dryRun } = parseArgs(process.argv.slice(2));
  const fixture = await exportDevSeed();

  console.log('\nExport summary:');
  for (const [table, rows] of Object.entries(fixture.tables)) {
    console.log(`  ${table.padEnd(24)} ${rows.length}`);
  }

  const json = JSON.stringify(fixture);
  const compressed = gzipSync(Buffer.from(json, 'utf8'), { level: 9 });
  console.log(
    `\nPayload size: ${(json.length / 1024).toFixed(1)} KB raw → ${(compressed.length / 1024).toFixed(1)} KB gzip`
  );

  if (dryRun) {
    console.log('\nDry run complete — no file written.');
    return;
  }

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, compressed);
  console.log(`\nWrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
