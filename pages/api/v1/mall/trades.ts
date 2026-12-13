import axios from 'axios';
import { format } from 'date-fns';
import { NextApiRequest, NextApiResponse } from 'next';
import prisma from '../../../../utils/prisma';
import { Prisma } from '@prisma/generated/client';
import { LebronTrade, NCTradeItem, NCTradeReport } from '../../../../types';
import { CheckAuth } from '../../../../utils/googleCloud';
import { getClientIp } from '@utils/api/clientIp';
import { formatLebronTradeSide, normalizeLebronPV } from '@utils/item/ncTrades';
import { UTCDate } from '@date-fns/utc';
const LEBRON_URL = process.env.LEBRON_API_URL;

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'POST') return POST(req, res);

  if (req.method == 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET');
    return res.status(200).json({});
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

async function POST(req: NextApiRequest, res: NextApiResponse<any>) {
  const { offered, received, notes, date } = req.body as NCTradeReport;

  if (!offered || !received || !date)
    return res.status(400).json({ error: 'Missing required fields' });

  let user = null;

  try {
    user = (await CheckAuth(req)).user;
  } catch (e) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!user || user.banned || !user.neopetsUser)
    return res.status(401).json({ error: 'Unauthorized' });

  const ip = getClientIp(req);

  const itemsCreate: Prisma.ncTradeItemsCreateManyTradeInput[] = [];

  offered.forEach((offeredItem) => {
    if (!offeredItem.item && !offeredItem.itemName) return;

    itemsCreate.push(toTradeItem(offeredItem, 'offered'));
  });

  received.forEach((receivedItem) => {
    if (!receivedItem.item && !receivedItem.itemName) return;

    itemsCreate.push(toTradeItem(receivedItem, 'received'));
  });

  const { tradeDate, itemsSent, itemsReceived } = tradeReportToOwlsTrade({
    date,
    offered,
    received,
    notes,
  });

  const body = {
    username: user.neopetsUser,
    trade_date: tradeDate,
    items_sent: itemsSent,
    items_received: itemsReceived,
    notes: notes,
  };

  let result;
  try {
    result = await axios.post(LEBRON_URL + 'report', body, {
      headers: {
        Authorization: 'Bearer ' + process.env.LEBRON_API_KEY,
        Referer: 'https://itemdb.com.br',
      },
    });
  } catch (error) {
    const lebron = toLebronError(error);
    if (!lebron) throw error;
    console.warn(
      '[mall/trades] Lebron refused the report:',
      lebron.lebronStatus,
      lebron.body.message
    );
    return res.status(lebron.status).json(lebron.body);
  }

  await prisma.ncTrade.create({
    data: {
      reporter_id: user.id,
      tradeDate: new Date(date),
      notes: notes,
      ip_address: ip,
      NCTradeItems: {
        createMany: {
          data: itemsCreate,
          skipDuplicates: true,
        },
      },
    },
  });

  return res
    .status(200)
    .json({ success: true, message: 'Trade submitted successfully', lebron: result.data });
}

/**
 * The documented errors of Lebron's POST /api/report, as an answer the report page can explain
 * (ITEMDB-87F). `null` for anything else (no response, other statuses), which stays a 500.
 * - 400: invalid input (e.g. "Invalid trade date.")
 * - 404: some of the items aren't in Lebron's database yet
 * - 500: Lebron failed to save the trade
 */
const toLebronError = (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.response) return null;
  const message: string | undefined =
    typeof error.response.data?.error === 'string' ? error.response.data.error : undefined;

  switch (error.response.status) {
    case 400:
      return { lebronStatus: 400, status: 422, body: { error: 'lebron-invalid-input', message } };
    case 404:
      return {
        lebronStatus: 404,
        status: 422,
        body: { error: 'items-not-found', items: parseMissingItems(message), message },
      };
    case 500:
      return { lebronStatus: 500, status: 502, body: { error: 'lebron-server-error', message } };
    default:
      return null;
  }
};

/**
 * Item names from Lebron's "Item(s) not found in DB: a, b" message (the docs say "Items"), or
 * `null` if it reads differently.
 */
const parseMissingItems = (message: unknown): string | null => {
  if (typeof message !== 'string') return null;
  const match = message.match(/not found in DB:\s*(.+)$/i);
  return match?.[1].trim() || null;
};

const tradeReportToOwlsTrade = (report: NCTradeReport): LebronTrade => {
  return {
    tradeDate: format(new UTCDate(report.date), 'yyyy-MM-dd') as any,
    notes: report.notes,
    itemsSent: formatLebronTradeSide(report.offered),
    itemsReceived: formatLebronTradeSide(report.received),
  };
};

const toTradeItem = (
  tradeItemRaw: NCTradeItem,
  type: 'offered' | 'received'
): Prisma.ncTradeItemsCreateManyTradeInput => {
  const normalizedPV = normalizeLebronPV(tradeItemRaw.personalValue);
  const tradeItem: Prisma.ncTradeItemsCreateManyTradeInput = {
    item_iid: tradeItemRaw.item?.internal_id,
    item_name: tradeItemRaw.itemName || undefined,
    quantity: Number(tradeItemRaw.quantity),
    personalValue: normalizedPV,
    pvMinValue: Number(normalizedPV.split('-').at(0)),
    pvMaxValue: Number(normalizedPV.split('-').at(-1)),
    type: type,
  };

  return tradeItem;
};
