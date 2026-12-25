import ReactDOMServer from 'react-dom/server';
import { getLatestItems } from '../v1/items';
import { NextApiRequest, NextApiResponse } from 'next';
import { Widget } from '../../../components/Widget/Widget';
import { getLatestPricedItems } from '../v1/prices';
import { ItemData } from '../../../types';
import { getTrendingItems } from '../v1/beta/trending';
import { getNCMallItemsData } from '../v1/mall';
import { ListService } from '@services/ListService';

const DEFAULT_LIMIT = 5;
/** This route skips the API middleware (no session or rate limit), so the cap is what bounds it. */
const MAX_LIMIT = 100;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const widgetType = (req.query.type as string) || 'latest-items';
  const limit = Math.min(
    Math.max(Math.trunc(Number(req.query.limit)) || DEFAULT_LIMIT, 1),
    MAX_LIMIT
  );
  const locale = (req.query.locale as string) || 'en';
  const showBadges = req.query.badges === 'true' ? true : false;

  let items: ItemData[] = [];

  if (widgetType === 'latest-items') {
    items = await getLatestItems(limit, true).catch(() => []);
  }

  if (widgetType === 'latest-prices') {
    items = (await getLatestPricedItems(limit, false).catch(() => [])) as ItemData[];
  }

  if (widgetType === 'trending-items') {
    items = await getTrendingItems(limit).catch(() => []);
  }

  if (widgetType === 'latest-ncmall') {
    items = await getNCMallItemsData(limit, false).catch(() => []);
  }

  if (widgetType === 'leaving-ncmall') {
    items = await getNCMallItemsData(limit, true).catch(() => []);
  }

  if (widgetType === 'list') {
    const list_id = req.query.list_id as string;
    const list_owner = req.query.list_owner as string;
    if (!list_id || !list_owner) return res.status(400).send('Required fields missing');

    const listService = ListService.initUser(null);

    const listItems = await listService.getListItems({
      listId: list_id,
      username: list_owner,
      limit,
    });

    if (!listItems) return res.status(404).send('List not found');

    items = listItems;
  }

  const html = ReactDOMServer.renderToStaticMarkup(
    <Widget items={items} locale={locale} showBadges={showBadges} />
  );

  // res.setHeader('Access-Control-Allow-Origin', '*');
  // res.setHeader('Access-Control-Allow-Methods', 'GET');
  // res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Cache-Control', 'public, s-maxage=600');
  res.status(200).send(html);
}
