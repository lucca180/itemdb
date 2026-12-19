import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { BANNED_XP_THRESHOLD, isLowXpWarning } from '@utils/auth/feedbackXp';
import type { BanReason } from '@components/Feedback/BannedNotice';
import { getLocalizedLoginRedirect, withLocalePrefix, type AppLocale } from '@utils/locales';

export async function buildFeedbackProtectedPageProps(locale: string, pathname: string) {
  const { user } = await getServerCurrentUser();
  const redirectPath = withLocalePrefix(pathname, locale as AppLocale);

  if (!user) {
    redirect(getLocalizedLoginRedirect(locale as AppLocale, redirectPath));
  }

  const cookieStore = await cookies();
  const shouldShowReminder = cookieStore.get('bbpb_new_policy_reminder')?.value !== 'true';
  const showLowXpWarning = isLowXpWarning(user);

  // banned users see why the page is unavailable (the API routes enforce the ban)
  let banReason: BanReason | null = null;
  if (user.banned) banReason = user.xp < BANNED_XP_THRESHOLD ? 'low-xp' : 'account';

  return { shouldShowReminder, showLowXpWarning, banReason, user };
}
