import { NextApiRequest, NextApiResponse } from 'next';
import { createListSlug, getImagePalette } from '..';
import { ListItemInfo } from '../../../../../../types';
import { CheckAuth } from '../../../../../../utils/googleCloud';
import prisma from '../../../../../../utils/prisma';
import { SeriesType } from '@prisma/generated/client';
import { isFullSyncList, slugify } from '@utils/utils';
import { ListService, type PutListItemInput } from '@services/ListService';
import { listMutationCacheTags, OFFICIAL_LISTS_CACHE_TAG, userListsTag } from '@utils/appCacheTags';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';
import { isListColorValid } from '@utils/list/listContexts';
import { canEditListInfo } from '@utils/list/listPermissions';
import { formatOfficialLabels, isOfficialListCategory } from '@utils/list/officialTaxonomy';
import { isSeriesDateInputValid, seriesDay, seriesDayToDate } from '@utils/list/seriesDates';
import { logOfficialListAction } from '@services/OfficialListLogService';
import { recordSlugChange } from '@utils/slugRedirect';

const INFO_UPDATE_KEYS = [
  'name',
  'description',
  'coverURL',
  'purpose',
  'visibility',
  'colorHex',
  'official',
  'sortInfo',
  'order',
  'officialTag',
  'officialCategory',
  'seriesType',
  'seriesStart',
  'seriesEnd',
  'listUserTag',
  'canBeLinked',
  'highlight',
  'highlightText',
  'groupByContext',
  'seoTitle',
  'seoDescription',
] as const;

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return GET(req, res);
  if (req.method === 'POST') return POST(req, res);
  if (req.method === 'PUT') return PUT(req, res);
  if (req.method === 'DELETE') return DELETE(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

/** `wasOfficial`: the list was official before the change, so it may have to leave the official pages. */
export async function revalidateListCaches(
  listId: number,
  extraListIds: number[] = [],
  { wasOfficial = false }: { wasOfficial?: boolean } = {}
) {
  const listIds = [listId, ...extraListIds];

  for (const id of listIds) {
    const list = await prisma.userList.findUnique({
      where: { internal_id: id },
      include: { user: true },
    });

    if (!list) continue;

    const ownerUsername = list.user.username ?? '';
    const username = list.official ? 'official' : ownerUsername;

    const tags = new Set([
      ...listMutationCacheTags(username, id),
      // official lists are tagged under 'official', but their owner's profile also shows them
      userListsTag(ownerUsername),
    ]);
    if (wasOfficial) tags.add(OFFICIAL_LISTS_CACHE_TAG);

    await triggerAppRevalidation({ tags: [...tags] });
  }
}

// get a list
const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id: list_id_or_slug } = req.query;
  const isOfficial = username === 'official';

  if (!username || !list_id_or_slug || Array.isArray(username) || Array.isArray(list_id_or_slug))
    return res.status(400).json({ error: 'Bad Request' });

  try {
    const listService = await ListService.initReq(req);

    const list = await listService.getList({
      username: username,
      list_id_or_slug: list_id_or_slug,
      isOfficial: isOfficial,
    });

    if (list && listService.user?.isAdmin) {
      const seo = await ListService.getListSeo(list.internal_id);
      return res.status(200).json({ ...list, ...seo });
    }

    return res.status(200).json(list);
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// updates a list / move items to another list / delete items
const POST = async (req: NextApiRequest, res: NextApiResponse) => {
  const { list_id } = req.query;
  const action = req.body.action ?? 'update';

  if (!list_id || Array.isArray(list_id)) return res.status(400).json({ error: 'Bad Request' });

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const list = await prisma.userList.findUnique({
      where: {
        internal_id: Number(list_id),
      },
    });

    if (!list) return res.status(404).json({ error: 'List not found' });

    if (list.user_id !== user.id && !user.isAdmin)
      return res.status(401).json({ error: 'Unauthorized' });

    const itemInfo = req.body.itemInfo as ListItemInfo[];
    const item_iids = itemInfo?.map((item) => item.item_iid);

    if (itemInfo?.length && action === 'update') {
      const invalid = ListService.getInvalidItemUpdate(itemInfo);
      if (invalid) return res.status(400).json({ error: invalid });

      await ListService.updateItems(Number(list_id), itemInfo);
      await logOfficialListAction(list, 'updateItems', { item_iids }, user);
      await revalidateListCaches(Number(list_id));
    }

    if (itemInfo?.length && action === 'delete') {
      const deleteResult = await ListService.deleteItemsByInternalId(
        Number(list_id),
        itemInfo.map((item) => item.internal_id)
      );

      await logOfficialListAction(list, 'removeItems', { item_iids }, user);
      await revalidateListCaches(Number(list_id));

      return res.status(200).json({
        success: true,
        message: `deleted ${deleteResult.count} items`,
      });
    }

    if (itemInfo?.length && (action === 'move' || action === 'copy')) {
      const shouldDelete = action === 'move';
      const listDestId = req.body.listDestId as string;

      if (!listDestId) return res.status(400).json({ error: 'listDestId is required' });

      const listDest = await prisma.userList.findUnique({
        where: {
          internal_id: Number(listDestId),
        },
      });

      if (!listDest) return res.status(400).json({ error: 'List not found' });

      if (listDest.user_id !== user.id && !user.isAdmin)
        return res.status(401).json({ error: 'Unauthorized' });

      const result = await ListService.moveOrCopyItems({
        sourceListId: Number(list_id),
        destListId: listDest.internal_id,
        items: itemInfo,
        move: shouldDelete,
      });

      const moveAction = shouldDelete ? 'moveItems' : 'copyItems';

      // copying out of an official list doesn't change it
      if (shouldDelete)
        await logOfficialListAction(
          list,
          moveAction,
          { toListId: listDest.internal_id, item_iids },
          user
        );

      await logOfficialListAction(
        listDest,
        moveAction,
        { fromListId: list.internal_id, item_iids },
        user
      );

      await revalidateListCaches(Number(list_id), [listDest.internal_id]);

      return res.status(200).json({
        success: true,
        message: `moved ${result.count} items`,
      });
    }

    // ----------------  UPDATE LIST ------------------ //

    const {
      name,
      description,
      coverURL,
      purpose,
      visibility,
      colorHex,
      official,
      sortInfo,
      order,
      officialTag,
      officialCategory,
      seriesType,
      seriesStart,
      seriesEnd,
      listUserTag,
      canBeLinked,
      highlight,
      highlightText,
      groupByContext,
    } = req.body as {
      name?: string;
      description?: string;
      coverURL?: string;
      purpose?: 'none' | 'trading' | 'seeking';
      visibility?: 'public' | 'private' | 'unlisted';
      colorHex?: string;
      official?: boolean;
      order?: string;
      officialTag?: string;
      officialCategory?: string | null;
      sortInfo?: { sortBy: string; sortDir: string };
      seriesType?: string;
      seriesStart?: string;
      seriesEnd?: string;
      listUserTag?: string;
      canBeLinked?: boolean;
      highlight?: string;
      highlightText?: string;
      groupByContext?: boolean;
    };

    const body = (req.body ?? {}) as Record<string, unknown>;
    const hasInfoUpdate = INFO_UPDATE_KEYS.some((key) => key in body && body[key] !== undefined);

    if (hasInfoUpdate) {
      // official lists: curators can manage items (handled above), but not the list itself
      if (!canEditListInfo({ official: list.official, ownerId: list.user_id }, user))
        return res.status(403).json({ error: 'Official lists can only be edited by admins' });

      if (visibility !== undefined && !['public', 'private', 'unlisted'].includes(visibility)) {
        return res.status(400).json({ error: 'Invalid visibility' });
      }

      if (purpose !== undefined && !['none', 'trading', 'seeking'].includes(purpose)) {
        return res.status(400).json({ error: 'Invalid purpose' });
      }

      if (!isListColorValid(colorHex)) {
        return res.status(400).json({ error: 'Invalid colorHex' });
      }

      const trimmedName = typeof name === 'string' ? name.trim() : undefined;
      if (name !== undefined && !trimmedName) {
        return res.status(400).json({ error: 'List name cannot be empty' });
      }

      // official-only fields are admin-only on any list
      const isAdmin = !!user.isAdmin;
      const nextOfficial = isAdmin && typeof official !== 'undefined' ? official : list.official;

      const hasListUserTag = 'listUserTag' in body && body.listUserTag !== undefined;
      const hasSeriesType = 'seriesType' in body && body.seriesType !== undefined;
      const hasSeriesStart = 'seriesStart' in body && body.seriesStart !== undefined;
      const hasSeriesEnd = 'seriesEnd' in body && body.seriesEnd !== undefined;

      const nextCategory =
        isAdmin && officialCategory !== undefined
          ? officialCategory || null
          : (list.official_category ?? null);

      if (isAdmin) {
        if (officialCategory && !isOfficialListCategory(officialCategory)) {
          return res.status(400).json({ error: 'Invalid officialCategory' });
        }
        // partial updates of a list that has no category yet still go through
        const setsCategory = officialCategory !== undefined || !list.official;
        if (nextOfficial && setsCategory && !nextCategory) {
          return res.status(400).json({ error: 'Official lists need an officialCategory' });
        }
        if (hasSeriesStart && !isSeriesDateInputValid(seriesStart)) {
          return res.status(400).json({ error: 'Invalid seriesStart date' });
        }
        if (hasSeriesEnd && !isSeriesDateInputValid(seriesEnd)) {
          return res.status(400).json({ error: 'Invalid seriesEnd date' });
        }
      }

      let colorHexVar = colorHex?.trim();

      if ((!colorHexVar || colorHexVar === '#000000') && coverURL) {
        const colors = await getImagePalette(coverURL).catch(() => null);
        colorHexVar = colors?.vibrant.hex ?? colorHexVar;
      }

      let slug = list.slug;
      // update slug
      if ((trimmedName && slugify(trimmedName) !== list.slug) || list.official !== nextOfficial) {
        if (/^\d+$/.test(trimmedName ?? list.name)) {
          return res.status(400).json({ error: 'List name cannot be a number' });
        }

        slug = await createListSlug(
          trimmedName ?? list.name,
          list.user_id,
          nextOfficial,
          list.internal_id
        );
      }

      const startDay = hasSeriesStart ? seriesDay(seriesStart) : null;
      const endDay = hasSeriesEnd ? seriesDay(seriesEnd) : null;

      await prisma.$transaction(async (tx) => {
        await tx.userList.update({
          where: {
            internal_id: Number(list_id),
          },
          data: {
            name: trimmedName,
            description,
            updatedAt: new Date(),
            cover_url: coverURL,
            colorHex: colorHexVar,
            official: isAdmin ? official : undefined,
            order: order ? Number(order) : undefined,
            purpose: purpose,
            visibility: visibility,
            official_category: isAdmin && officialCategory !== undefined ? nextCategory : undefined,
            official_tag:
              isAdmin && officialTag !== undefined
                ? formatOfficialLabels(officialTag, nextCategory)
                : undefined,
            sortBy: sortInfo?.sortBy,
            sortDir: sortInfo?.sortDir,
            listUserTag: hasListUserTag ? listUserTag?.trim() || null : undefined,
            canBeLinked: canBeLinked ?? undefined,
            ...(isAdmin
              ? {
                  ...(hasSeriesType
                    ? {
                        seriesType:
                          seriesType === 'none' || !seriesType ? null : (seriesType as SeriesType),
                      }
                    : {}),
                  ...(hasSeriesStart
                    ? { seriesStart: startDay ? seriesDayToDate(startDay) : null }
                    : {}),
                  ...(hasSeriesEnd ? { seriesEnd: endDay ? seriesDayToDate(endDay) : null } : {}),
                }
              : {}),
            slug: slug,
            highlight: highlight?.trim() ?? undefined,
            highlightText: highlightText?.trim() ?? undefined,
            groupByContext: typeof groupByContext === 'boolean' ? groupByContext : undefined,
            ...ListService.adminListSeoWriteData(req.body, isAdmin),
          },
        });

        // only /lists/official/<slug> URLs get redirects: a slug counts only while the list is official
        await recordSlugChange(tx, {
          kind: 'official_list',
          targetId: list.internal_id,
          oldSlug: list.official ? list.slug : null,
          newSlug: nextOfficial ? slug : null,
        });
      });

      // also logs a list being made (or no longer) official
      await logOfficialListAction(
        { internal_id: list.internal_id, official: list.official || nextOfficial },
        'updateInfo',
        { fields: Object.keys(req.body).filter((key) => key !== 'action') },
        user
      );
    }

    await revalidateListCaches(Number(list_id), [], { wasOfficial: list.official });

    return res.status(200).json({ success: true, message: 'list updated' });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

// add item to list
const PUT = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id, alertDuplicates } = req.query;

  if (!username || !list_id || Array.isArray(username) || Array.isArray(list_id))
    return res.status(400).json({ error: 'Bad Request' });

  const items = req.body.items as PutListItemInput[];

  if (!items) return res.status(400).json({ error: 'Bad Request' });

  try {
    const parsedListId = Number(list_id);

    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const list = await prisma.userList.findUnique({
      where: {
        internal_id: parsedListId,
      },
      include: {
        items: alertDuplicates === 'true',
      },
    });

    if (!list) return res.status(400).json({ error: 'List Not Found' });

    if (list.user_id !== user.id && !user.isAdmin)
      return res.status(403).json({ error: 'Forbidden' });

    if (alertDuplicates === 'true') {
      const itemIids = new Set(items.map((item) => Number(item.item_iid)));
      const hasDuplicates = list.items.filter((item) => itemIids.has(item.item_iid));

      if (hasDuplicates.length) {
        return res.status(400).json({ error: 'Duplicate Items', data: hasDuplicates });
      }
    }
    await ListService.upsertItems(parsedListId, items);
    await logOfficialListAction(
      list,
      'addItems',
      { item_iids: items.map((item) => Number(item.item_iid)) },
      user
    );
    await revalidateListCaches(parsedListId);

    return res.status(200).json({ success: true, message: 'items upserted' });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
};

const DELETE = async (req: NextApiRequest, res: NextApiResponse) => {
  const { list_id, hide } = req.query;
  if (!list_id || Array.isArray(list_id)) return res.status(400).json({ error: 'Bad Request' });

  let justHide = hide === 'true';

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const list = await prisma.userList.findUnique({
      where: {
        internal_id: Number(list_id),
      },
    });

    if (!list) return res.status(400).json({ error: 'List not found' });

    if (list.user_id !== user.id && !user.isAdmin)
      return res.status(401).json({ error: 'Unauthorized' });

    const item_internal_ids = req.body.item_iid as string[];

    if (!item_internal_ids || !item_internal_ids.length)
      return res.status(400).json({ error: 'Bad Request' });

    if (isFullSyncList(list.dynamicType)) justHide = true;

    if (justHide) {
      await ListService.hideItems(
        list.internal_id,
        item_internal_ids.map((iid) => Number(iid))
      );
    } else {
      await ListService.removeItems(
        Number(list_id),
        item_internal_ids.map((iid) => Number(iid))
      );
    }

    await logOfficialListAction(
      list,
      justHide ? 'hideItems' : 'removeItems',
      { item_iids: item_internal_ids.map((iid) => Number(iid)) },
      user
    );

    await revalidateListCaches(Number(list_id));

    return res.status(200).json({
      success: true,
      message: `deleted items`,
    });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};
