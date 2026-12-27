import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SetMainColor } from '@components/Layout/SetMainColor';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import { getStaticAppMetadata } from '@app/utils/appPage';
import { routing } from '@utils/locales';
import { getTranslations } from 'next-intl/server';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { OfficialListsPageBody } from './OfficialListsPage';

const mainColor = '#4962ecc7';
const ogImage = {
  url: 'https://images.neopets.com/games/tradingcards/premium/0911.gif',
  width: 150,
  height: 150,
};

type OfficialListsPageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ cat?: string | string[]; apply?: string | string[] }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  const metadata = await getStaticAppMetadata({
    title: t('General.official-lists'),
    description: t('Lists.officialList-description'),
    pathname: '/lists/official',
  });

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      images: [ogImage],
    },
  };
}

export default function OfficialListsPage({ params, searchParams }: OfficialListsPageProps) {
  return (
    <Suspense fallback={<AppServerLayoutSkeleton />}>
      <OfficialListsPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function OfficialListsPageContent({ params, searchParams }: OfficialListsPageProps) {
  const { locale } = await params;
  const { cat, apply } = await searchParams;
  const initialCat = Array.isArray(cat) ? cat[0] : cat;
  const { user } = await getServerCurrentUser();
  const canEdit = user?.isAdmin ?? false;

  return (
    <>
      <SetMainColor color={mainColor} />
      <OfficialListsPageBody
        locale={locale}
        initialCat={initialCat}
        canEdit={canEdit}
        initialApplyOpen={apply !== undefined}
      />
    </>
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
