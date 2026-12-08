import type { NextApiRequest, NextApiResponse } from 'next';
import prisma from '../../../../utils/prisma';
import { Prisma } from '@prisma/generated/client';
import { verifyListJWT } from '@utils/api/api-utils';
import { buildSearchQueryParts } from '../../../../utils/search/queryBuilder';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const query = (req.query.s as string)?.trim() ?? '';
  const forceCategory = req.query.forceCategory as string | undefined;
  const isRestock = req.query.isRestock === 'true' || undefined;

  const listId = req.query.list_id ? Number(req.query.list_id) : undefined;

  const list = listId ? { id: listId, includeHidden: false } : undefined;

  if (listId && !isNaN(listId)) {
    const listJWT = req.headers['x-itemdb-list-jwt'] as string | undefined;

    if (!listJWT) return res.status(401).json({ error: 'Unauthorized' });

    if (!(await verifyListJWT(listJWT, listId)))
      return res.status(401).json({ error: 'Unauthorized' });
  }

  const result = await getSearchStats(query, {
    list,
    forceCategory,
    isRestock,
  });

  res.json(result);
}

type SearchStatsParams = {
  list?: {
    id: number;
    includeHidden?: boolean;
  };
  forceCategory?: string;
  isRestock?: boolean;
};

export const getSearchStats = async (resQuery: string, params?: SearchStatsParams) => {
  const { list, forceCategory, isRestock } = params || {};
  const queryParts = buildSearchQueryParts({
    query: resQuery.trim() ?? '',
    list,
    forceCategory,
    isRestock,
    applyQueryFilters: false,
    mode: 'facets',
  });

  // Facet key -> column of the filtered rows. zone_label comes from the WearableData join below.
  const groups: { key: string; column: string }[] = [
    { key: 'category', column: 'category' },
    { key: 'isWearable', column: 'isWearable' },
    { key: 'status', column: 'status' },
    { key: 'type', column: 'type' },
    { key: 'isNeohome', column: 'isNeohome' },
    { key: 'isBD', column: 'isBD' },
    { key: 'canEat', column: 'canEat' },
    { key: 'canRead', column: 'canRead' },
    { key: 'canPlay', column: 'canPlay' },
    { key: 'canOpen', column: 'canOpen' },
    { key: 'saleStatus', column: 'stats' },
  ];
  const facetColumns = Prisma.raw(groups.map((group) => `temp.${group.column}`).join(', '));

  // One scan, grouped by every facet column at once: MariaDB returns only the distinct value
  // combinations (hundreds), which are summed per facet below. Each item is one row of `temp`
  // (SaleStats joins on a unique key, the list filter is an EXISTS), so COUNT(*) counts items.
  // Not one GROUP BY per facet in a UNION ALL: MariaDB re-evaluates the shared CTE for each
  // branch (~7× slower). Not every row aggregated in JS either: the empty query returns ~80k
  // rows, and parsing and counting them blocked the event loop for over a second.
  const [comboRows, zoneRows] = (await Promise.all([
    prisma.$queryRaw`
      SELECT ${facetColumns}, COUNT(*) AS count
      FROM (
        ${queryParts.tempQuery}
      ) as temp
      ${queryParts.whereQuery}
      GROUP BY ${facetColumns}
    `,
    // Zone counts every canonical wearable row of the filtered items.
    prisma.$queryRaw`
      SELECT w.zone_label, COUNT(*) AS count
      FROM (
        ${queryParts.tempQuery}
      ) as temp
      JOIN WearableData w ON w.item_iid = temp.internal_id AND w.isCanonical = 1
      ${queryParts.whereQuery}
      GROUP BY w.zone_label
    `,
  ])) as [Record<string, unknown>[], { zone_label: unknown; count: bigint }[]];

  const result: { [id: string]: { [id: string]: number } | number } = {};

  for (const group of groups) result[group.key] = {};
  result.zone_label = {};

  const addCount = (groupKey: string, value: unknown, count: number) => {
    const groupResult = result[groupKey] as { [id: string]: number };
    let name = value?.toString() || 'Unknown';
    name = name === '0' ? 'false' : name === '1' ? 'true' : name;
    if (CAPITALIZED_FACETS.includes(groupKey)) name = capitalize(name);
    groupResult[name] = (groupResult[name] ?? 0) + count;
  };

  for (const row of comboRows) {
    const count = Number(row.count);
    for (const group of groups) addCount(group.key, row[group.column], count);
  }

  for (const row of zoneRows) addCount('zone_label', row.zone_label, Number(row.count));

  return result;
};

// Free-text facets are shown capitalized ("book" and "Book" become one "Book" entry). The columns
// use a case-insensitive collation, so filtering by either spelling already matched both.
// The other facets keep their raw keys (np, true, ets…), which the UI reads directly.
const CAPITALIZED_FACETS = ['category', 'zone_label'];

const capitalize = (name: string) =>
  name
    .toLowerCase()
    .replace(/(^|\s)(\S)/g, (_, space: string, char: string) => space + char.toUpperCase());
