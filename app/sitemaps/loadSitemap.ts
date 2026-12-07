import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import prisma from '@utils/prisma';
import { restockShopInfo, slugify } from '@utils/utils';
import { officialCategorySlugs } from '@app/[locale]/lists/official/_categories';
import { allSpecies, findPetColorName, petColorSlug } from '@utils/pet-utils';
import { fetchAllNeopetsColors } from '@utils/pet-colors';
import { wp } from '@pages/api/wp/posts';
import { loadPetStylesSitemapPaths } from '@utils/petStyles/sitemapPaths';
import { STATIC_SITEMAP_PATHS } from '@utils/sitemap';

/**
 * Data of the dynamic sitemaps (`/sitemaps/index.xml`, `/sitemaps/<n>.xml`, see
 * `app/sitemaps/[page]/route.ts`).
 *
 * Cached per page as `[path, lastmod]` pairs, before the EN/PT expansion: the XML of a page is
 * ~4 MB and a cache entry that size would be slow to read back. Crawlers fetch these often and
 * an item page's lastmod changes at most with a new price, so hours of staleness are fine.
 */

const SITEMAP_CACHE_TAG = 'sitemaps';
const ITEMS_PER_PAGE = 5000;

/** A sitemap URL before the EN/PT expansion: path without locale, and optional lastmod. */
export type SitemapPath = [path: string, lastmod?: string];

/** Number of item pages, one sitemap each. */
export async function loadSitemapPageCount(): Promise<number> {
  'use cache';
  cacheTag(SITEMAP_CACHE_TAG);
  cacheLife('hours');

  const itemCount = await prisma.items.count();
  return Math.max(1, Math.ceil(itemCount / ITEMS_PER_PAGE));
}

/** Every URL of sitemap `pageNum`, in sitemap order. Empty when the page has nothing. */
export async function loadSitemapPaths(pageNum: number): Promise<SitemapPath[]> {
  'use cache';
  cacheTag(SITEMAP_CACHE_TAG);
  cacheLife('hours');

  const [items, officialLists, colorSpecies, articlePaths, petStylesPaths, allNeopetsColors] =
    await Promise.all([
      prisma.items.findMany({
        select: { internal_id: true, slug: true, updatedAt: true },
        orderBy: { name: 'asc' },
        take: ITEMS_PER_PAGE,
        skip: pageNum * ITEMS_PER_PAGE,
      }),
      prisma.userList.findMany({
        where: { official: true },
        select: { internal_id: true, updatedAt: true, slug: true },
        take: 50,
        skip: pageNum * 50,
      }),
      prisma.colorSpecies.findMany({ skip: pageNum * 200, take: 200 }),
      pageNum === 0 ? loadArticlePaths() : Promise.resolve([] as SitemapPath[]),
      pageNum === 0 ? loadPetStylesSitemapPaths() : Promise.resolve([] as string[]),
      fetchAllNeopetsColors(),
    ]);

  const itemLastmods = await loadItemLastmods(items);

  const staticPaths: SitemapPath[] =
    pageNum === 0 ? STATIC_SITEMAP_PATHS.map((path) => [path]) : [];

  const restockPaths: SitemapPath[] = Object.values(restockShopInfo)
    .slice(pageNum * 10, pageNum * 10 + 10)
    .flatMap((shop): SitemapPath[] => [
      [`/restock/${slugify(shop.name)}`],
      ...(Number(shop.id) >= 0 ? [[`/restock/${slugify(shop.name)}/practice`] as SitemapPath] : []),
    ]);

  const officialListsPaths: SitemapPath[] = officialLists.map((list) => [
    `/lists/official/${list.slug ?? list.internal_id}`,
    list.updatedAt.toISOString(),
  ]);

  const itemPaths: SitemapPath[] = items.map((item) => [
    `/item/${item.slug}`,
    itemLastmods.get(item.internal_id)!.toISOString(),
  ]);

  const colorSpeciesPaths: SitemapPath[] = colorSpecies.flatMap((info, i) => {
    const speciesName = allSpecies[info.species_id];
    const colorName = findPetColorName(info.color_id, allNeopetsColors);

    const paths: SitemapPath[] = [];

    if (i === 0) {
      Object.values(allNeopetsColors)
        .slice(pageNum, (pageNum + 1) * 100)
        .forEach((color) => paths.push([`/rainbow-pool/${petColorSlug(color)}`]));

      Object.values(allSpecies)
        .slice(pageNum, (pageNum + 1) * 100)
        .forEach((species) => paths.push([`/rainbow-pool/${petColorSlug(species)}`]));
    }

    if (!speciesName || !colorName) return paths;

    const speciesSlug = petColorSlug(speciesName);
    const colorSlug = petColorSlug(colorName);
    if (!speciesSlug || !colorSlug) return paths;

    return [...paths, [`/rainbow-pool/${speciesSlug}/${colorSlug}`]];
  });

  // Official categories live at /lists/official/<slug> (registry in app/[locale]/lists/official/_categories).
  const officialListsCats: SitemapPath[] = officialCategorySlugs
    .slice(pageNum * 10, pageNum * 10 + 10)
    .map((cat) => [`/lists/official/${cat}`]);

  const speciesOutfitsPaths: SitemapPath[] = Object.values(allSpecies)
    .slice(pageNum * 10, pageNum * 10 + 10)
    .map((species) => [`/hub/outfits/${species.toLowerCase()}`]);

  return [
    ...staticPaths,
    ...articlePaths,
    ...petStylesPaths.map((path): SitemapPath => [path]),
    ...restockPaths,
    ...officialListsPaths,
    ...itemPaths,
    ...colorSpeciesPaths,
    ...officialListsCats,
    ...speciesOutfitsPaths,
  ];
}

/**
 * Last change of each item: its `updatedAt`, or its newest price (itemdb or Owls) when later.
 * Only the newest price date per item is read (grouped in SQL); loading every price row of the
 * 5000 items made each sitemap page read hundreds of thousands of rows.
 */
async function loadItemLastmods(items: { internal_id: number; updatedAt: Date }[]) {
  const ids = items.map((item) => item.internal_id);
  const [prices, owlsPrices] = ids.length
    ? await Promise.all([
        prisma.itemPrices.groupBy({
          by: ['item_iid'],
          where: { item_iid: { in: ids } },
          _max: { addedAt: true },
        }),
        prisma.owlsPrice.groupBy({
          by: ['item_iid'],
          where: { item_iid: { in: ids } },
          _max: { addedAt: true },
        }),
      ])
    : [[], []];

  const lastmods = new Map(items.map((item) => [item.internal_id, item.updatedAt]));
  for (const row of [...prices, ...owlsPrices]) {
    const current = row.item_iid != null ? lastmods.get(row.item_iid) : undefined;
    const priceDate = row._max.addedAt;
    if (current && priceDate && priceDate > current) lastmods.set(row.item_iid!, priceDate);
  }
  return lastmods;
}

/** WordPress articles (up to 20 pages of 100); empty when WordPress fails. */
async function loadArticlePaths(): Promise<SitemapPath[]> {
  try {
    const paths: SitemapPath[] = [];
    for (let page = 1; page <= 20; page++) {
      const { data } = await wp.get('/posts', {
        params: {
          per_page: 100,
          page,
          _fields: 'slug,modified_gmt,date_gmt',
        },
      });

      const batch = data as { slug: string; modified_gmt?: string; date_gmt?: string }[];
      if (!batch.length) break;

      for (const post of batch) {
        if (!post.slug) continue;
        paths.push([`/articles/${post.slug}`, post.modified_gmt || post.date_gmt || undefined]);
      }

      if (batch.length < 100) break;
    }

    return paths;
  } catch {
    return [];
  }
}
