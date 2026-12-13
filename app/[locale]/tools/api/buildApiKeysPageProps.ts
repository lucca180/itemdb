import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { getFormatter } from 'next-intl/server';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { getLocalizedLoginRedirect, withLocalePrefix, type AppLocale } from '@utils/locales';
import { canCreateApiKeys, getAPIKeys } from '@services/ApiKeyService';
import type { APIKeyData } from '@types';

export type ApiKeyDisplayItem = APIKeyData & {
  createdAtFormatted: string;
};

export type ApiKeysPageData = {
  apiKeys: ApiKeyDisplayItem[];
  activeKeysCount: number;
  canCreateKeys: boolean;
};

export async function buildApiKeysPageProps(locale: string): Promise<ApiKeysPageData> {
  const { user } = await getServerCurrentUser();
  const redirectPath = withLocalePrefix('/tools/api', locale as AppLocale);

  if (!user) {
    redirect(getLocalizedLoginRedirect(locale as AppLocale, redirectPath));
  }

  if (user.banned) {
    notFound();
  }

  const [apiKeys, formatter] = await Promise.all([getAPIKeys(user.id), getFormatter()]);

  return {
    apiKeys: apiKeys.map((key) => ({
      ...key,
      createdAtFormatted: formatter.dateTime(new Date(key.createdAt)),
    })),
    activeKeysCount: apiKeys.filter((key) => key.active).length,
    canCreateKeys: canCreateApiKeys(user.createdAt),
  };
}
