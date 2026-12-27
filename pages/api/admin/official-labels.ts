import type { NextApiRequest, NextApiResponse } from 'next';
import prisma from '@utils/prisma';
import { CheckAuth } from '@utils/googleCloud';
import { splitOfficialTag } from '@services/ListService';

/** Every label in use on official lists, most used first (suggestions of the admin form). */
export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { user } = await CheckAuth(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (!user.isAdmin) return res.status(403).json({ error: 'Forbidden' });

    const lists = await prisma.userList.findMany({
      where: { official: true, official_tag: { not: null } },
      select: { official_tag: true },
    });

    // Spellings that only differ in case count as one label; the first one found is shown.
    const uses = new Map<string, { label: string; count: number }>();
    for (const label of lists.flatMap((list) => splitOfficialTag(list.official_tag))) {
      const use = uses.get(label.toLowerCase());
      if (use) use.count++;
      else uses.set(label.toLowerCase(), { label, count: 1 });
    }

    const labels = [...uses.values()].sort((a, b) => b.count - a.count).map(({ label }) => label);
    return res.status(200).json(labels);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
