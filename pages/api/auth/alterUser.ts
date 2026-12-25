import prisma from '../../../utils/prisma';
import type { NextApiRequest, NextApiResponse } from 'next';
import { CheckAuth } from '../../../utils/googleCloud';
import { User as dbUser } from '@prisma/generated/client';
import { rawToUser } from './login';
import { invalidateCachedUser } from '@utils/auth/userCache';
import { isReservedUsername, isValidUsername } from '@utils/auth/username';
import { isValidLocale } from '@utils/locales';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { neopetsUser, prefLang, username } = req.body as {
    neopetsUser: string;
    prefLang: string;
    username: string;
  };

  try {
    const authRes = await CheckAuth(req);
    const authUser = authRes.user;
    if (!authUser || authUser.banned) return res.status(401).json({ error: 'Unauthorized' });

    if (!isValidUsername(neopetsUser) || !isValidUsername(username))
      return res.status(400).json({ error: 'Invalid username or neopetsUser' });

    if (!authUser.username && isReservedUsername(username))
      return res.status(400).json({ error: 'Username not available' });

    const dbUser = (await prisma.user.update({
      where: { id: authUser.id },
      data: {
        neo_user: neopetsUser,
        // can only be set once
        username: authUser.username || username,
        pref_lang: isValidLocale(prefLang) ? prefLang : undefined,
      },
    })) as dbUser;

    if (!dbUser) return res.status(400).json({ error: 'user not found' });

    void invalidateCachedUser(authUser.id);

    const user = rawToUser(dbUser, true);

    res.json(user);
  } catch (e: any) {
    console.error(e);
    res.status(400).json({ error: 'Something went wrong' });
  }
}
