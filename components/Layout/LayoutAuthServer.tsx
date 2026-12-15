import { cookies, headers } from 'next/headers';
import { after } from 'next/server';
import { isToday } from 'date-fns';
import { getClientIp } from '@utils/api/clientIp';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { LayoutAuth } from '@components/Layout/AuthButton';
import { getCachedSiteAlert } from '@components/Layout/siteAlert';
import { getCachedNowUntil } from '@utils/getCachedNow';
import { TEASER_LAUNCH_AT_MS, getTeaserHref, isHeaderTeaserActive } from '@utils/homeTeaser';
import prisma from '@utils/prisma';

export async function LayoutAuthServer() {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get('session')?.value;
  const { user, refreshedSessionCookie } = sessionCookie
    ? await getServerCurrentUser()
    : { user: null, refreshedSessionCookie: null };

  if (user) {
    // Request APIs can't be read inside `after` in Server Components, so read the ip first.
    const ip = getClientIp(await headers()) || '';
    const userId = user.id;
    const lastLogin = user.lastLogin;

    // `isToday` reads the clock, so it runs after the response (never during prerender).
    after(() => {
      if (isToday(new Date(lastLogin))) return;

      prisma.user
        .update({
          where: { id: userId },
          data: {
            last_login: new Date(),
            last_ip: ip,
          },
        })
        .then(() => {})
        .catch(() => {});
    });
  }

  const [nowMs, siteAlert] = await Promise.all([
    getCachedNowUntil([TEASER_LAUNCH_AT_MS]),
    getCachedSiteAlert(),
  ]);
  // The Review site alert already links there, right above the header.
  const showHeaderTeaser = isHeaderTeaserActive(nowMs) && siteAlert.message !== 'review2026';

  // Server Components can't set cookies, so the client re-issues it (see LayoutAuth).
  return (
    <LayoutAuth
      initialUser={user}
      needsSessionRefresh={!!refreshedSessionCookie}
      headerTeaserHref={showHeaderTeaser ? getTeaserHref() : null}
    />
  );
}
