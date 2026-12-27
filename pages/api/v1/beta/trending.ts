import { NextApiRequest, NextApiResponse } from 'next';
import { getManyItems } from '../items/many';
import prisma from '../../../../utils/prisma';
import { UserList } from '../../../../types';
import { hasAnyOfficialTag, parseOfficialTagQuery, rawToList } from '@services/ListService';
import { getClient } from '@umami/api-client';
import { restockShopInfo, slugify } from '../../../../utils/utils';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return GET(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

async function GET(req: NextApiRequest, res: NextApiResponse<any>) {
  let { limit } = req.query;
  if (!limit) limit = '8';

  const sorted = await getTrendingItems(parseInt(limit as string));
  return res.status(200).json(sorted);
}

// Static env names: dynamic `process.env[...]` access opts 'use cache' callers out of cross-deploy cache reuse.
export const getUmamiEnv = () => {
  return {
    url: process.env.NEXT_PUBLIC_UMAMI_URL_2 || '',
    site_id: process.env.NEXT_PUBLIC_UMAMI_ID_2 || '',
    user_id: process.env.UMAMI_API_CLIENT_USER_ID_2 || '',
    secret: process.env.UMAMI_API_CLIENT_SECRET_2 || '',
    endpoint: process.env.UMAMI_API_CLIENT_ENDPOINT_2 || '',
    type: 'path',
  };
};

const env = getUmamiEnv();
const client =
  env.endpoint && env.site_id
    ? getClient({
        userId: env.user_id,
        secret: env.secret,
        apiEndpoint: env.endpoint,
      })
    : null;

type WebsiteMetrics = {
  data: {
    x: string;
    y: number;
  }[];
};

export const getTrendingItems = async (limit: number) => {
  if (!client) return [];

  const statsRes = (await client.getWebsiteMetrics(env.site_id, {
    startAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).getTime(),
    endAt: Date.now(),
    type: env.type,
    // @ts-expect-error missing type
    search: 'item/',
    excludeBounce: true,
    limit: limit + 10,
  })) as WebsiteMetrics;

  const popularItemsStats: any = {};

  (statsRes.data ?? []).map((data) => {
    const slug = data.x.split('/').pop();
    if (!slug) return;

    popularItemsStats[slug] = {
      slug: slug,
      pageviews: data.y,
    };
  });

  const items = await getManyItems({ slug: Object.keys(popularItemsStats) });

  const sorted = Object.values(items).sort((a, b) => {
    if (popularItemsStats[a.slug!]?.pageviews > popularItemsStats[b.slug!]?.pageviews) return -1;
    if (popularItemsStats[a.slug!]?.pageviews < popularItemsStats[b.slug!]?.pageviews) return 1;
    return 0;
  });

  return sorted.slice(0, limit);
};

const FEATURED_SLUGS = process.env.FEATURED_LISTS?.split(',') ?? [];
const FEATURED_UNTIL = process.env.FEATURED_UNTIL ? Number(process.env.FEATURED_UNTIL) : null;

/** `excludeIds`: lists to skip, e.g. the ones an event card on the same page already shows. */
export const getTrendingLists = async (limit: number, excludeIds: number[] = []) => {
  const popularListsStats: any = {};

  if (client) {
    const statsRes = (await client.getWebsiteMetrics(env.site_id, {
      startAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).getTime(),
      endAt: Date.now(),
      type: env.type,
      // @ts-expect-error missing type
      search: '/lists/official/',
      excludeBounce: true,
      limit: (limit + excludeIds.length) * 10,
    })) as WebsiteMetrics;

    (statsRes.data ?? []).map((pageData) => {
      if (!pageData.x.startsWith('/lists/official/')) return;
      const slug = pageData.x.split('/').pop();
      if (!slug) return;
      popularListsStats[slug] = {
        slug: slug,
        pageviews: pageData.y,
      };
    });
  }

  const isFeaturedActive = FEATURED_UNTIL ? Date.now() < FEATURED_UNTIL : false;
  const targetSlugs = [
    ...(isFeaturedActive ? FEATURED_SLUGS : []),
    ...Object.keys(popularListsStats),
  ];

  if (!targetSlugs.length) return [];

  const lists = await prisma.userList.findMany({
    where: {
      slug: {
        in: targetSlugs,
      },
      official: true,
    },
    include: {
      user: true,
    },
  });

  const sorted = lists.sort((a, b) => {
    const aPageViews = popularListsStats[a.slug!]?.pageviews ?? 0;
    const bPageViews = popularListsStats[b.slug!]?.pageviews ?? 0;
    return bPageViews - aPageViews;
  });

  const featuredLists = (
    isFeaturedActive ? sorted.filter((list) => FEATURED_SLUGS.includes(list.slug ?? '')) : []
  ).sort((a, b) => FEATURED_SLUGS.indexOf(a.slug ?? '') - FEATURED_SLUGS.indexOf(b.slug ?? ''));

  const otherLists = isFeaturedActive
    ? sorted.filter((list) => !FEATURED_SLUGS.includes(list.slug ?? ''))
    : sorted;

  const sortedLists: UserList[] = [...featuredLists, ...otherLists].map((listRaw) =>
    rawToList(listRaw, listRaw.user)
  );

  return sortedLists.filter((x) => !excludeIds.includes(x.internal_id)).slice(0, limit);
};

export const getTrendingShops = async (limit: number) => {
  if (!client) return [];

  const statsRes = (await client.getWebsiteMetrics(env.site_id, {
    startAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).getTime(),
    endAt: Date.now(),
    type: env.type,
    // @ts-expect-error missing type
    search: 'restock/',
    excludeBounce: true,
    limit: limit * 2,
  })) as WebsiteMetrics;

  const popularShopsStats: any = {};

  (statsRes.data ?? []).map((pageData) => {
    const slug = pageData.x.split('/').pop();
    if (!slug || slug.includes('dashboard')) return;

    popularShopsStats[slug] = {
      slug: slug,
      pageviews: pageData.y,
    };
  });

  const shops = Object.values(restockShopInfo).filter(
    (shop) => !!popularShopsStats[slugify(shop.name)]
  );

  const sorted = shops.sort((a, b) => {
    const aPageViews = popularShopsStats[slugify(a.name)]?.pageviews ?? 0;
    const bPageViews = popularShopsStats[slugify(b.name)]?.pageviews ?? 0;

    return bPageViews - aPageViews;
  });

  return sorted.slice(0, limit);
};

const FEATURED_TVW_SLUGS = process.env.FEATURED_TVW_LISTS?.split(',') ?? [];
const FEATURED_TVW_UNTIL = process.env.FEATURED_TVW_UNTIL
  ? Number(process.env.FEATURED_TVW_UNTIL)
  : null;

export const getTVWLists = async (limit: number) => {
  const lists = await getTrendingLists(10000);
  const tvwLists = lists.filter((list) => list.officialTag.includes('The Void Within'));

  const isFeaturedActive = FEATURED_TVW_UNTIL ? Date.now() < FEATURED_TVW_UNTIL : false;

  const featuredLists = (
    isFeaturedActive ? tvwLists.filter((list) => FEATURED_TVW_SLUGS.includes(list.slug ?? '')) : []
  ).sort(
    (a, b) => FEATURED_TVW_SLUGS.indexOf(a.slug ?? '') - FEATURED_TVW_SLUGS.indexOf(b.slug ?? '')
  );

  const otherLists = isFeaturedActive
    ? tvwLists.filter((list) => !FEATURED_TVW_SLUGS.includes(list.slug ?? ''))
    : tvwLists;

  const sortedLists: UserList[] = [...featuredLists, ...otherLists];

  return sortedLists.slice(0, limit);
};

/** `cat` accepts several comma-separated tags and returns lists matching any of them. */
export const getTrendingCatLists = async (cat: string, limit: number) => {
  const tags = parseOfficialTagQuery(cat);
  const lists = await getTrendingLists(10000);
  const targetLists = lists.filter((list) => hasAnyOfficialTag(list, tags));

  const envKey = cat.split(' ').join('_').toUpperCase();

  const FEATURED_UNTIL = process.env[`FEATURED_${envKey}_UNTIL`]
    ? Number(process.env[`FEATURED_${envKey}_UNTIL`])
    : 0;

  const FEATURED_SLUGS = process.env[`FEATURED_${envKey}_LISTS`]?.split(',') ?? [];

  const isFeaturedActive = FEATURED_UNTIL ? Date.now() < FEATURED_UNTIL : false;

  const featuredLists = (
    isFeaturedActive ? targetLists.filter((list) => FEATURED_SLUGS.includes(list.slug ?? '')) : []
  ).sort((a, b) => FEATURED_SLUGS.indexOf(a.slug ?? '') - FEATURED_SLUGS.indexOf(b.slug ?? ''));

  const otherLists = isFeaturedActive
    ? targetLists.filter((list) => !FEATURED_SLUGS.includes(list.slug ?? ''))
    : targetLists;

  const sortedLists: UserList[] = [...featuredLists, ...otherLists];
  return sortedLists.slice(0, limit);
};
