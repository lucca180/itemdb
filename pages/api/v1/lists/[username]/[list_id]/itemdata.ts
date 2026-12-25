import { NextApiRequest, NextApiResponse } from 'next';
import { redis_setDataCount } from '@utils/api/redis';
import { ListService, LIST_ITEMS_MAX_LIMIT } from '@services/ListService';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return GET(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id: list_id_or_slug, asObject } = req.query;
  const isOfficial = username === 'official';
  let startTime = Date.now();
  if (
    !username ||
    !list_id_or_slug ||
    Array.isArray(username) ||
    Array.isArray(list_id_or_slug) ||
    !req.url
  )
    return res.status(400).json({ error: 'Bad Request' });

  try {
    startTime = updateServerTime('init list service', startTime, res);
    const listService = await ListService.initReq(req);

    const list = await listService.getList({ username, list_id_or_slug, skipSync: true });
    if (!list) return res.status(404).json({ error: 'List not found' });

    const itemData = await listService.getListItems({
      list,
      asObject: asObject === 'true',
      limit: LIST_ITEMS_MAX_LIMIT,
    });

    startTime = updateServerTime('get-item-data', startTime, res);

    if (!itemData) return res.status(404).json({ error: 'List not found' });

    const publicCache = isOfficial
      ? 'max-age=0, s-maxage=1800, stale-while-revalidate=3600'
      : 'max-age=0, s-maxage=180, stale-while-revalidate=300';

    res.setHeader(
      'Cache-Control',
      listService.isPrivateResponse(list) ? 'private, no-store' : publicCache
    );

    redis_setDataCount(Object.keys(itemData).length, req);

    updateServerTime('set-redis', startTime, res);

    return res.status(200).json(itemData);
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

const updateServerTime = (label: string, startTime: number, response: NextApiResponse) => {
  const endTime = Date.now();
  const value = endTime - startTime;
  const serverTime = response.getHeader('Server-Timing') || '';
  const newServerTime = serverTime
    ? `${serverTime}, ${label};dur=${value}`
    : `${label};dur=${value}`;

  response.setHeader('Server-Timing', newServerTime);
  return endTime;
};
