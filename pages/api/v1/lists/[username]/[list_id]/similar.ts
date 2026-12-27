import { NextApiRequest, NextApiResponse } from 'next';
import prisma from '../../../../../../utils/prisma';
import { rawToList, splitOfficialTag } from '@services/ListService';
import { UserList } from '../../../../../../types';
import { ListService } from '@services/ListService';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') return GET(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

const GET = async (req: NextApiRequest, res: NextApiResponse) => {
  const { username, list_id_or_slug } = req.query;
  const isOfficial = username === 'official';

  const limit = req.query.limit ? parseInt(req.query.limit as string) : 3;

  if (!isOfficial) return res.status(400).json({ error: 'Bad Request' });

  if (
    !username ||
    !list_id_or_slug ||
    Array.isArray(username) ||
    Array.isArray(list_id_or_slug) ||
    !req.url
  )
    return res.status(400).json({ error: 'Bad Request' });

  const listService = ListService.init();

  const list = await listService.getList({
    username: username as string,
    list_id_or_slug: list_id_or_slug,
    isOfficial,
  });

  if (!list) return res.status(404).json({ error: 'List not found' });

  const result = await getSimilarLists(list, limit);

  return res.status(200).json(result);
};

export const getSimilarLists = async (list: UserList, limit: number) => {
  const name = list.name;
  const { officialCategory, officialTag } = list;

  const similarIdsRaw = (await prisma.$queryRaw`
    select internal_id from userlist
      where official = 1 AND 
      ( 
        MATCH name AGAINST (${name} IN NATURAL LANGUAGE MODE) OR 
        MATCH description AGAINST (${name} IN NATURAL LANGUAGE MODE)
      )
      ORDER BY MATCH name AGAINST (${name} IN NATURAL LANGUAGE MODE) desc, MATCH description AGAINST (${name} IN NATURAL LANGUAGE MODE) desc, updatedAt desc
  `) as { internal_id: number }[];

  const ids = similarIdsRaw
    .map((x) => x.internal_id)
    .filter((id) => id !== list.internal_id)
    .slice(0, limit);

  // Not enough matches by text: complete with lists that share labels or the category.
  if (ids.length < limit && (officialCategory || officialTag.length)) {
    const related = await prisma.userList.findMany({
      where: {
        official: true,
        OR: [
          ...(officialCategory ? [{ official_category: officialCategory }] : []),
          ...officialTag.map((label) => ({ official_tag: { contains: label } })),
        ],
        NOT: { internal_id: { in: [list.internal_id, ...ids] } },
      },
      select: { internal_id: true, official_tag: true, official_category: true },
    });

    // Most labels in common first; the category breaks ties.
    const wanted = new Set(officialTag.map((label) => label.toLowerCase()));
    const score = (x: { official_tag: string | null; official_category: string | null }) => {
      const labels = splitOfficialTag(x.official_tag);
      const shared = labels.filter((label) => wanted.has(label.toLowerCase())).length;
      return shared * 2 + Number(!!officialCategory && x.official_category === officialCategory);
    };

    // `contains` also matches part of a label ("Games" in "Mobile Games"): those score 0.
    const ranked = related
      .map((x) => ({ id: x.internal_id, score: score(x) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    ids.push(...ranked.slice(0, limit - ids.length).map((x) => x.id));
  }

  if (!ids.length) return [];

  // Only the final lists are read, and without `items`: a common word in the name ("prizes")
  // matches hundreds of lists, and loading their 100k+ items blocked the event loop for 1s+.
  const similarLists = await prisma.userList.findMany({
    where: { internal_id: { in: ids } },
    include: { user: true },
  });

  return similarLists
    .sort((a, b) => ids.indexOf(a.internal_id) - ids.indexOf(b.internal_id))
    .map((raw) => rawToList(raw, raw.user, false));
};
