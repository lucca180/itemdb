import Color from 'color';
import { NextApiRequest, NextApiResponse } from 'next';
import { getSwatches } from 'colorthief';
import { ColorType, UserList } from '../../../../../types';
import { CheckAuth } from '../../../../../utils/googleCloud';
import prisma from '../../../../../utils/prisma';
import { slugify } from '../../../../../utils/utils';
import { ListService } from '@services/ListService';
import { OFFICIAL_LISTS_CACHE_TAG, userListsTag } from '@utils/appCacheTags';
import { isListColorValid } from '@utils/list/listContexts';
import { formatOfficialLabels, isOfficialListCategory } from '@utils/list/officialTaxonomy';
import { getRandomName } from '@utils/randomName';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';
import { logOfficialListAction } from '@services/OfficialListLogService';
import {
  officialCategorySlugs,
  RESERVED_OFFICIAL_SLUGS,
} from '@app/[locale]/lists/official/_categories';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return GET(req, res);
  if (req.method === 'POST') return POST(req, res);
  if (req.method === 'DELETE') return DELETE(req, res);
  if (req.method === 'PUT') return PUT(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// gets all lists of a user
const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, officialTag, lite } = req.query;
  if (!username || typeof username !== 'string')
    return res.status(400).json({ error: 'Bad Request' });

  const listService = await ListService.initReq(req);

  if (officialTag && username === 'official') {
    const result = await listService.getOfficialListsCat(officialTag as string, 3000);
    return res.status(200).json(result);
  }

  try {
    if (lite === 'true') {
      const lists = await listService.getUserListsLite({ username });
      return res.status(200).json(lists);
    }

    const lists = await listService.getUserLists({ username });

    return res.status(200).json(lists);
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// creates a new list
const POST = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username } = req.query;
  const {
    name,
    description,
    coverURL,
    purpose,
    visibility,
    colorHex,
    official,
    officialTag,
    officialCategory,
    sortInfo,
    canBeLinked,
    listUserTag,
    highlight,
    highlightText,
  } = req.body;

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (user.username !== username && !user.isAdmin)
      return res.status(403).json({ error: 'Forbidden' });

    if (!purpose || !visibility) return res.status(400).json({ error: 'Bad Request' });

    if (!['public', 'private', 'unlisted'].includes(visibility))
      return res.status(400).json({ error: 'Bad Request' });

    if (!['none', 'trading', 'seeking'].includes(purpose))
      return res.status(400).json({ error: 'Bad Request' });

    if (!isListColorValid(colorHex)) return res.status(400).json({ error: 'Invalid colorHex' });

    const listName = typeof name === 'string' && name.trim() ? name.trim() : getRandomName();

    let colorHexVar = colorHex?.trim();

    if ((!colorHexVar || colorHexVar === '#000000') && coverURL) {
      const colors = await getImagePalette(coverURL).catch(() => {
        return null;
      });

      colorHexVar = colors?.vibrant.hex ?? colorHexVar;
    }

    if (/^\d+$/.test(listName)) {
      return res.status(400).json({ error: 'List name cannot be a number' });
    }

    // official-only fields are admin-only
    const isOfficial = !!user.isAdmin && !!official;

    if (user.isAdmin && officialCategory && !isOfficialListCategory(officialCategory))
      return res.status(400).json({ error: 'Invalid officialCategory' });

    if (isOfficial && !officialCategory)
      return res.status(400).json({ error: 'Official lists need an officialCategory' });

    const slug = await createListSlug(listName, user.id, isOfficial);

    const list = await prisma.userList.create({
      data: {
        name: listName,
        description,
        cover_url: coverURL,
        colorHex: colorHexVar,
        official: user.isAdmin ? official : undefined,
        official_category: (user.isAdmin && officialCategory) || undefined,
        official_tag: user.isAdmin
          ? formatOfficialLabels(officialTag, officialCategory)
          : undefined,
        sortBy: sortInfo?.sortBy || undefined,
        sortDir: sortInfo?.sortDir || undefined,
        canBeLinked: canBeLinked ?? true, // create as true by default
        listUserTag: listUserTag ?? null,
        purpose: purpose as 'none' | 'trading' | 'seeking',
        visibility: visibility as 'public' | 'private' | 'unlisted',
        slug: slug,
        user_id: user.id,
        highlight: highlight?.trim() ?? undefined,
        highlightText: highlightText?.trim() ?? undefined,
        visibleItemCount: 0,
        ...ListService.adminListSeoWriteData(req.body, user.isAdmin),
      },
    });

    await logOfficialListAction(list, 'createList', { name: list.name }, user);

    await triggerAppRevalidation({
      tags: [
        userListsTag(username as string),
        ...(list.official ? [OFFICIAL_LISTS_CACHE_TAG] : []),
      ],
    });

    return res.status(200).json({ success: true, message: list });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
};

// deletes a list
const DELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username } = req.query;
  let listsIds = req.body.listIds;

  if (!listsIds) return res.status(400).json({ error: 'Bad Request' });
  listsIds = listsIds.map((id: string) => Number(id)) as number[];

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (user.username !== username && !user.isAdmin)
      return res.status(403).json({ error: 'Forbidden' });

    // official lists can only be deleted by admins
    if (!user.isAdmin) {
      const officialCount = await prisma.userList.count({
        where: { internal_id: { in: listsIds }, official: true },
      });

      if (officialCount > 0)
        return res.status(403).json({ error: 'Official lists can only be deleted by admins' });
    }

    // only admins reach this with official lists: grab them for the log before deleting
    const officialLists = user.isAdmin
      ? await prisma.userList.findMany({
          where: { internal_id: { in: listsIds }, official: true },
          select: { internal_id: true, official: true, name: true },
        })
      : [];

    const result = await prisma.userList.deleteMany({
      where: {
        internal_id: {
          in: listsIds,
        },
        user_id: user.isAdmin ? undefined : user.id,
        official: user.isAdmin ? undefined : false,
      },
    });

    for (const list of officialLists) {
      await logOfficialListAction(list, 'deleteList', { name: list.name }, user);
    }

    await triggerAppRevalidation({
      tags: [
        userListsTag(username as string),
        ...(officialLists.length ? [OFFICIAL_LISTS_CACHE_TAG] : []),
      ],
    });

    return res.status(200).json({ success: true, message: result });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
};

// handles list reorder
const PUT = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username } = req.query;
  if (!username || typeof username !== 'string')
    return res.status(400).json({ error: 'Bad Request' });

  const lists = req.body.lists as UserList[];

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (user.username !== username && !user.isAdmin)
      return res.status(403).json({ error: 'Forbidden' });

    // `order` only sorts the owner's profile, so curators may reorder their official lists too,
    // but without bumping `updatedAt` (shown publicly as the official list "last updated" date)
    const officialIds = new Set(
      (
        await prisma.userList.findMany({
          where: { internal_id: { in: lists.map((list) => list.internal_id) }, official: true },
          select: { internal_id: true },
        })
      ).map((list) => list.internal_id)
    );

    const updateLists = lists.map((list) =>
      prisma.userList.update({
        where: {
          internal_id: list.internal_id,
          user_id: user.isAdmin ? undefined : user.id,
        },
        data: {
          order: list.order,
          updatedAt: officialIds.has(list.internal_id) ? undefined : new Date(),
        },
      })
    );

    const result = await prisma.$transaction(updateLists);

    await triggerAppRevalidation({ tags: [userListsTag(username)] });

    return res.status(200).json({ success: true, message: result });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// ---- COLORS ---- //

type Palette = {
  lab: number[];
  hsv: number[];
  rgb: number[];
  hex: string;
  type: string;
  population: number;
};

export const getImagePalette = async (image_url: string): Promise<Record<ColorType, Palette>> => {
  CHECK_IMG_URL(image_url);

  // colorthief's Node loader hands the source to sharp(), which can't fetch remote URLs.
  const res = await fetch(image_url);
  if (!res.ok) throw new Error(`Failed to fetch ${image_url}: ${res.status}`);
  const palette = await getSwatches(Buffer.from(await res.arrayBuffer()));

  const colors: any = {};

  for (const [key, val] of Object.entries(palette)) {
    const color = Color.rgb((val?.color.array() as number[] | undefined) ?? [255, 255, 255]);
    const lab = color.lab().round().array();
    const hsv = color.hsv().round().array();
    const hex = color.hex();

    const colorData = {
      lab: lab,
      hsv: hsv,
      rgb: color.rgb().round().array(),

      hex: hex,

      type: key.toLowerCase(),
      population: val?.color.population ?? 0,
    };

    colors[key.toLowerCase()] = colorData;
  }

  return colors;
};

export const CHECK_IMG_URL = (image_url: string) => {
  try {
    const domain = new URL(image_url);
    const hostname = domain.hostname;
    if (
      ![
        'itemdb.com.br',
        'magnetismotimes.com',
        'images.neopets.com',
        'pets.neopets.com',
        'neopets.com',
        'www.neopets.com',
        'uploads.neopets.com',
        'imgur.com',
        'i.imgur.com',
      ].includes(hostname)
    )
      throw 'Invalid domain';

    if (!image_url.match(/\.(jpeg|jpg|gif|png)$/)) throw 'Invalid image format';
  } catch (e) {
    throw 'Invalid image URL';
  }
};

/**
 * First free slug for `name`: the slug itself, else the lowest free `-2`, `-3`...
 * The unique key is (slug, user_id), so every list of the owner counts, official or not.
 * Official lists are also served at /lists/official/<slug>, so other official lists count too.
 * `excludeListId` is the list being renamed: its current slug is free for itself.
 */
export const createListSlug = async (
  name: string,
  userId: string,
  isOfficial: boolean,
  excludeListId?: number
) => {
  const slug = slugify(name);

  const lists = await prisma.userList.findMany({
    where: {
      slug: { startsWith: slug },
      OR: isOfficial ? [{ user_id: userId }, { official: true }] : [{ user_id: userId }],
      ...(excludeListId ? { NOT: { internal_id: excludeListId } } : {}),
    },
    select: { slug: true },
  });

  const taken = new Set<string | null>(lists.map((x) => x.slug));
  // Official lists share /lists/official/<slug> with the category pages, where categories win.
  if (isOfficial) {
    officialCategorySlugs.forEach((s) => taken.add(s));
    RESERVED_OFFICIAL_SLUGS.forEach((s) => taken.add(s));
  }
  if (!taken.has(slug)) return slug;

  let suffix = 2;
  while (taken.has(`${slug}-${suffix}`)) suffix++;

  return `${slug}-${suffix}`;
};
