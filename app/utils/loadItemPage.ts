import { cache } from 'react';
import type { Metadata } from 'next';
import { getCachedItem, getCachedItemInternalId } from '@app/_components/Item/loadUtils';
import { ItemData } from '@types';
import {
  buildItemDbHreflangAlternates,
  getItemDbCanonical,
  normalizeItemDbLocale,
} from '@app/utils/appPage';
import { getDefaultSEO } from '@utils/SEO';
import { findSlugRedirectTarget } from '@utils/slugRedirect';
import { cacheLife, cacheTag } from 'next/cache';
import { itemSlugRedirectTag } from '@utils/appCacheTags';
import { cacheLifeNotFound } from '@app/utils/cacheLifeNotFound';
import { hasDisplayedDrops } from '@app/_components/Item/Drops/loadItemDrops';
import { needsDrops } from '@app/_components/Item/itemPageGates';
import {
  buildItemMetaDescription,
  truncateItemOgDescription,
} from '@app/_components/Item/seo/buildItemMetaDescription';

export type ItemPageRouteMetadataResult =
  | { type: 'notFound' }
  | { type: 'redirect'; href: `/item/${string}`; item: ItemData }
  | { type: 'ok'; item: ItemData };

export async function buildItemPageMetadata(item: ItemData, locale: string): Promise<Metadata> {
  const normalizedLocale = normalizeItemDbLocale(locale);
  const pathname = `/item/${item.slug}` as const;
  const canonical = getItemDbCanonical(pathname, normalizedLocale);
  const hreflang = buildItemDbHreflangAlternates(pathname);
  const hasDropsCard = needsDrops(item)
    ? await hasDisplayedDrops(item.internal_id, item.useTypes.canOpen)
    : false;
  const description = buildItemMetaDescription(item, normalizedLocale, { hasDropsCard });
  const ogDescription = truncateItemOgDescription(item.description) || description;
  const defaultSeo = getDefaultSEO(locale);

  return {
    title: { absolute: `${item.name} | Neopets Item Database` },
    description,
    alternates: {
      canonical,
      languages: {
        ...hreflang.languages,
      },
    },
    openGraph: {
      type: 'website',
      url: canonical,
      title: item.name,
      description: ogDescription,
      siteName: defaultSeo.openGraph?.siteName,
      locale: defaultSeo.openGraph?.locale,
      images: [{ url: item.image, width: 80, height: 80, alt: item.name }],
    },
    twitter: {
      card: 'summary',
      site: defaultSeo.twitter?.site,
      title: item.name,
      description: ogDescription,
    },
    other: {
      'theme-color': item.color.hex,
    },
  };
}

async function resolveItemSlug(slugParam: string): Promise<ItemPageRouteMetadataResult> {
  'use cache';
  // Exactly one cacheLife per invocation: 404s are never cached (newly added items show up at once).
  const notFound = (): ItemPageRouteMetadataResult => {
    cacheLifeNotFound();
    return { type: 'notFound' };
  };

  if (!slugParam) return notFound();

  const isIdNumber = !isNaN(Number(slugParam));
  let item: ItemData | null | undefined;

  if (isIdNumber) {
    item = await getCachedItem(Number(slugParam));
    if (!item) return notFound();
  } else {
    let internalId = await getCachedItemInternalId(slugParam);

    if (!internalId) {
      // An old slug of a renamed item loads the item and redirects to its current slug below.
      // Expires as soon as an item takes this slug (claimItemSlugs / recordSlugChange).
      internalId = await findSlugRedirectTarget('item', slugParam);
      if (internalId) cacheTag(itemSlugRedirectTag(slugParam));
    }

    item = internalId ? await getCachedItem(internalId) : null;
    if (!item) return notFound();
  }

  // Inherits getCachedItem's tags (root + data), so edits and new prices reach it
  cacheLife('itemSection');

  const shouldRedirect = isIdNumber ? Boolean(item.slug) : slugParam !== item.slug;
  if (shouldRedirect) {
    return { type: 'redirect', href: `/item/${item.slug}`, item };
  }

  return { type: 'ok', item };
}

export const resolveItemRoute = cache(
  async (slugParam: string): Promise<ItemPageRouteMetadataResult> => resolveItemSlug(slugParam)
);
