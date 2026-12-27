import { NextApiRequest, NextApiResponse } from 'next';
import { ExtendedSearchQuery, User } from '../../../../../../types';
import { CheckAuth } from '../../../../../../utils/googleCloud';
import prisma from '../../../../../../utils/prisma';
import { searchItemIds } from '@pages/api/v1/search';
import { Prisma } from '@prisma/generated/client';
import { isSameHour, startOfHour } from 'date-fns';
import { ListService } from '@services/ListService';
import { LogService } from '@services/ActionLogService';
import { canEditListInfo } from '@utils/list/listPermissions';
import { logOfficialListAction } from '@services/OfficialListLogService';
import { OFFICIAL_LISTS_CACHE_TAG } from '@utils/appCacheTags';
import { triggerAppRevalidation } from '@utils/triggerAppRevalidation';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  // return res.status(405).json({ error: 'Method not allowed' });

  if (req.method === 'GET') return GET(req, res);
  if (req.method === 'POST') return POST(req, res);
  // if (req.method === 'PUT') return PUT(req, res);
  // if (req.method === 'DELETE') return DELETE(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id: list_id_or_slug } = req.query;
  const isOfficial = username === 'official';

  if (!username || !list_id_or_slug || Array.isArray(username) || Array.isArray(list_id_or_slug))
    return res.status(400).json({ error: 'Bad Request' });

  const listService = await ListService.initReq(req);
  const list = await listService.getList({
    username,
    list_id_or_slug,
    isOfficial,
  });
  if (!list) return res.status(404).json({ error: 'List not found' });

  const user = listService.user;

  const canShow = isOfficial || list.owner.username === user?.username;
  if (!canShow) return res.status(403).json({ error: 'Unauthorized' });

  if (!list.dynamicType) return res.status(400).json({ error: 'List is not dynamic' });

  const logs = await prisma.actionLogs.findMany({
    where: {
      subject_id: list.internal_id.toString(),
      actionType: 'dynamicListSync',
    },
    orderBy: {
      addedAt: 'desc',
    },
  });

  const dynamicLogs = [];
  const itemIds = new Set<number>();

  for (const log of logs) {
    const { logData } = log;
    const { added, removed } = logData as DynamicSyncLog;

    dynamicLogs.push({
      added,
      removed,
      addedAt: log.addedAt,
    });

    added.map((itemId: number) => itemIds.add(itemId));
    removed.map((itemId: number) => itemIds.add(itemId));
  }

  return res.status(200).json({ dynamicLogs, item_iids: Array.from(itemIds) });
};

const POST = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id } = req.query;

  if (!username || !list_id || Array.isArray(list_id))
    return res.status(400).json({ error: 'Missing username or list_id' });

  const { queryData, linked_id, dynamicType } = req.body;

  if (!['addOnly', 'removeOnly', 'fullSync', 'search'].includes(dynamicType))
    return res.status(400).json({ error: 'Invalid dynamic type' });

  let user: User | null = null;

  try {
    user = (await CheckAuth(req)).user;

    if (!user || user.username !== username) return res.status(401).json({ error: 'Unauthorized' });
  } catch (e) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const targetList = await prisma.userList.findFirst({
    where: {
      internal_id: parseInt(list_id),
      user: {
        username: username as string,
      },
    },
  });

  if (!targetList) return res.status(404).json({ error: 'List not found' });

  if (!canEditListInfo({ official: targetList.official, ownerId: targetList.user_id }, user))
    return res.status(403).json({ error: 'Official lists can only be edited by admins' });

  if (targetList.dynamicQuery || targetList.linkedListId)
    return res.status(400).json({ error: 'List is already dynamic' });

  // ---------- handle linked list ---------- //

  if (linked_id) {
    const linkedList = await prisma.userList.findFirst({
      where: {
        internal_id: parseInt(linked_id),
      },
      include: {
        user: true,
      },
    });

    if (!linkedList) return res.status(404).json({ error: 'Linked list not found' });

    if (linkedList.visibility === 'private' && linkedList.user.username !== username)
      return res.status(403).json({ error: 'Unauthorized' });

    const newList = await prisma.userList.update({
      where: {
        internal_id: parseInt(list_id),
      },
      data: {
        dynamicType: dynamicType,
        linkedListId: parseInt(linked_id),
      },
    });

    await logOfficialListAction(
      targetList,
      'setDynamic',
      { dynamicType, linkedListId: newList.linkedListId },
      user
    );

    await syncDynamicList(parseInt(list_id), true);
    if (targetList.official) await triggerAppRevalidation({ tags: [OFFICIAL_LISTS_CACHE_TAG] });
    return res.status(200).json(newList);
  }

  // ---------- handle dynamic list ---------- //

  if (!queryData) return res.status(400).json({ error: 'Missing query data' });

  const newList = await prisma.userList.update({
    where: {
      internal_id: parseInt(list_id),
    },
    data: {
      dynamicType: dynamicType,
      dynamicQuery: queryData,
    },
  });

  await logOfficialListAction(targetList, 'setDynamic', { dynamicType }, user);

  await syncDynamicList(parseInt(list_id), true);
  if (targetList.official) await triggerAppRevalidation({ tags: [OFFICIAL_LISTS_CACHE_TAG] });
  return res.status(200).json(newList);
};

export const syncDynamicList = async (list_id: number, force = false) => {
  const start = Date.now();
  const targetList = await prisma.userList.findFirst({
    where: {
      internal_id: list_id,
    },
  });

  if (
    !targetList ||
    (!targetList.dynamicQuery && !targetList.linkedListId) ||
    !targetList.dynamicType
  )
    return null;

  const previousLastSync = targetList.lastSync;
  const firstSync = !targetList.lastSync;

  // Claim this hour atomically so concurrent page loads cannot all sync the same list
  // (that race caused Prisma P2034 deadlocks on ListItems inserts).
  if (!force) {
    if (previousLastSync && isSameHour(previousLastSync, new Date())) return null;

    const hourStart = startOfHour(new Date());
    const claimed = await prisma.userList.updateMany({
      where: {
        internal_id: list_id,
        OR: [{ lastSync: null }, { lastSync: { lt: hourStart } }],
      },
      data: { lastSync: new Date() },
    });
    if (claimed.count === 0) return null;
  }

  try {
    const { linkedListId, dynamicType } = targetList;
    let dynamicQueries = targetList.dynamicQuery as ExtendedSearchQuery | ExtendedSearchQuery[];

    const logData: DynamicSyncLog = {
      added: [],
      removed: [],
      runtime: 0,
    };

    const isFullSync = dynamicType === 'fullSync' || dynamicType === 'search';

    const dynamicChanges: {
      create: { list_id: number; item_iid: number }[];
      deleteByIid: number[];
    } = {
      create: [],
      deleteByIid: [],
    };

    if (linkedListId) {
      if (dynamicType === 'addOnly' || dynamicType === 'fullSync' || firstSync) {
        const res = (await prisma.$queryRaw`
        select item_iid from listitems
        where list_id = ${linkedListId}
        and item_iid not in (select item_iid from listitems where list_id = ${list_id})
        and isHidden = 0
      `) as any;

        for (const item of res as { item_iid: number }[]) {
          logData.added.push(item.item_iid);
          dynamicChanges.create.push({ list_id, item_iid: item.item_iid });
        }
      }

      if (dynamicType === 'removeOnly' || dynamicType === 'fullSync' || firstSync) {
        const res = (await prisma.$queryRaw`
        select item_iid from listitems
        where list_id = ${list_id}
        and item_iid not in (select item_iid from listitems where list_id = ${linkedListId} and isHidden = 0)
      `) as any;

        for (const item of res as { item_iid: number }[]) {
          logData.removed.push(item.item_iid);
          dynamicChanges.deleteByIid.push(item.item_iid);
        }
      }
    }

    if (dynamicQueries) {
      if (!Array.isArray(dynamicQueries)) dynamicQueries = [dynamicQueries];
      const idsSet = new Set<number>();

      const prom = [];

      for (const dynamicQuery of dynamicQueries) {
        dynamicQuery.limit = dynamicType === 'search' ? 100000 : 4000;
        dynamicQuery.page = 0;

        const searchProm = searchItemIds(dynamicQuery.s, dynamicQuery).then((ids) => {
          ids.forEach((id) => idsSet.add(id));
        });

        prom.push(searchProm);
      }

      await Promise.all(prom);

      let item_iids = Array.from(idsSet);
      item_iids = item_iids.length > 0 ? item_iids : [-1]; // join() throws an error if the array is empty

      if (dynamicType === 'addOnly' || isFullSync || firstSync) {
        const res = (await prisma.$queryRaw`
        select internal_id from items where internal_id in (${Prisma.join(item_iids)})
        and internal_id not in (select item_iid from listitems where list_id = ${list_id})
      `) as any;

        for (const item of res as { internal_id: number }[]) {
          logData.added.push(item.internal_id);
          dynamicChanges.create.push({ list_id, item_iid: item.internal_id });
        }
      }

      if (dynamicType === 'removeOnly' || isFullSync || firstSync) {
        const res = (await prisma.$queryRaw`
        select item_iid from listitems where list_id = ${list_id} 
        and item_iid not in (${Prisma.join(item_iids)})
      `) as any;

        for (const item of res as { item_iid: number }[]) {
          logData.removed.push(item.item_iid);
          dynamicChanges.deleteByIid.push(item.item_iid);
        }
      }
    }

    await ListService.applyDynamicItemChanges(list_id, dynamicChanges);

    logData.runtime = Date.now() - start;
    const isLogEmpty = !logData.added.length && !logData.removed.length;

    await Promise.all([
      prisma.userList.update({
        where: {
          internal_id: list_id,
        },
        data: {
          lastSync: new Date(),
        },
      }),
      !isLogEmpty && !firstSync
        ? LogService.createLog(
            'dynamicListSync',
            logData,
            targetList.internal_id.toString(),
            'itemdb_system'
          )
        : null,
    ]);

    return true;
  } catch (error) {
    // Release the hour claim so a later request can retry after a failed sync.
    if (!force) {
      try {
        await prisma.userList.update({
          where: { internal_id: list_id },
          data: { lastSync: previousLastSync },
        });
      } catch {
        // ignore restore failure; original error is more important
      }
    }
    throw error;
  }
};

type DynamicSyncLog = {
  added: number[];
  removed: number[];
  runtime: number;
};
