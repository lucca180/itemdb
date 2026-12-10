import prisma from '../../../utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';
import { CheckAuth } from '../../../utils/googleCloud';
import { LogService } from '@services/ActionLogService';
import { invalidateCachedUser } from '@utils/auth/userCache';

const SYSTEM_USER_ID = 'UmY3BzWRSrhZDIlxzFUVxgRXjfi1'; // itemdb_system account

// messages sent to the itemdb team: private, so they are deleted instead of anonymized
const PRIVATE_FEEDBACK_TYPES = ['feedback', 'officialApply', 'reportFeedback'];

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { confirmMail } = req.body;

    const { user } = await CheckAuth(req);
    if (!user) return res.status(404).json({ error: 'user not found' });

    if (user.isAdmin) return res.status(403).json({ error: 'Forbidden' });

    if (!confirmMail || confirmMail !== user.email)
      return res.status(404).json({ error: 'user not found' });

    const [officialLists, ncTrades] = await deleteUserData(user.id, user.email);

    void invalidateCachedUser(user.id);

    // the id no longer links to anyone, but tells which accounts to delete again after a restore
    await LogService.createLog(
      'deleteUser',
      {
        movedOfficialLists: officialLists.count,
        movedNcTrades: ncTrades.count,
      },
      user.id
    );

    res.setHeader(
      'Set-Cookie',
      'session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax;'
    );

    return res.status(200).json({ success: true });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong' });
  }
}

/**
 * Deletes the account and everything that identifies its owner (see the Privacy Policy).
 *
 * Contributions with public utility stay without email, ip or author. Deleting the user row
 * cascades to lists, restock sessions and API keys, and clears `user_id` everywhere else, so the
 * rows that stay must be cleaned before it.
 */
const deleteUserData = (userId: string, email: string) =>
  prisma.$transaction([
    prisma.userList.updateMany({
      where: { user_id: userId, official: true },
      data: { user_id: SYSTEM_USER_ID },
    }),
    prisma.ncTrade.updateMany({
      where: { reporter_id: userId },
      data: { reporter_id: SYSTEM_USER_ID, ip_address: null },
    }),
    // the email also matches messages sent while logged out
    prisma.feedbacks.deleteMany({
      where: { type: { in: PRIVATE_FEEDBACK_TYPES }, OR: [{ user_id: userId }, { email }] },
    }),
    // `json` is a stringified object that also holds the ip in old rows
    prisma.$executeRaw`
      UPDATE Feedbacks
      SET email = NULL,
        ip_address = '0',
        json = JSON_QUOTE(JSON_REMOVE(JSON_UNQUOTE(json), '$.ip'))
      WHERE user_id = ${userId}
    `,
    prisma.dataCollecting.updateMany({
      where: { user_id: userId },
      data: { ip_address: '-1' },
    }),
    prisma.actionLogs.updateMany({
      where: { user_id: userId },
      data: { ip_address: null },
    }),
    prisma.user.delete({ where: { id: userId } }),
  ]);
