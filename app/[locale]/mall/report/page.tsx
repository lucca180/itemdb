import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cacheLife } from 'next/cache';
import { Heading, Separator, Text } from '@chakra-ui/react';
import { getTranslations } from 'next-intl/server';
import HeaderCard from '@components/Card/HeaderCard';
import { BreadcrumbsView } from '@components/Breadcrumbs/BreadcrumbsView';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import { SetMainColor } from '@components/Layout/SetMainColor';
import { getStaticAppMetadata } from '@app/utils/appPage';
import { ItemService } from '@services/ItemService';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { routing } from '@utils/locales';
import { NCTradeReportFaq } from './NCTradeReportFaq';
import { NCTradeReportSkeleton, NCTradeReportWorkbench } from './NCTradeReportWorkbench';
import { NC_STAPLES, type StoredItemRef } from './ncTradeReportUtils';

const REPORT_NAV_COLOR = '#cd9c33';
const REPORT_HEADER_COLOR = '#FDB927';
const REPORT_OG_IMAGE = {
  url: 'https://images.neopets.com/altador/altadorcup/h5/images/hauntedwoods/player1.png',
  width: 300,
  height: 300,
  alt: 'White Weewoo',
};

type PageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  const metadata = await getStaticAppMetadata({
    title: t('Owls.report-owls-trade'),
    description: t('Owls.description'),
    pathname: '/mall/report',
  });

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      images: [REPORT_OG_IMAGE],
    },
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default function NcTradeReportPage({ params }: PageProps) {
  return (
    <>
      <SetMainColor color={REPORT_NAV_COLOR} />
      <Suspense fallback={<AppServerLayoutSkeleton />}>
        <NcTradeReportShell params={params} />
      </Suspense>
    </>
  );
}

async function NcTradeReportShell({ params }: PageProps) {
  const [{ locale }, t, stapleItems] = await Promise.all([
    params,
    getTranslations(),
    loadStapleItems(),
  ]);

  return (
    <>
      <HeaderCard
        image={{
          src: REPORT_OG_IMAGE.url,
          alt: 'owls thumbnail',
        }}
        color={REPORT_HEADER_COLOR}
        breadcrumb={
          <BreadcrumbsView
            locale={locale}
            useAppDir
            breadcrumbList={[
              {
                position: 1,
                name: t('Layout.home'),
                item: '/',
              },
              {
                position: 2,
                name: t('Owls.breadcrumb-mall'),
                item: '/mall',
              },
              {
                position: 3,
                name: t('Owls.breadcrumb-report'),
                item: '/mall/report',
              },
            ]}
          />
        }
      >
        <Heading as="h1" size="lg">
          {t('Owls.report-owls-trade')}
        </Heading>
        <Text as="h2">{t('Owls.description')}</Text>
      </HeaderCard>

      <Suspense fallback={<NCTradeReportSkeleton />}>
        <NCTradeReportAuthGate stapleItems={stapleItems} />
      </Suspense>

      <Separator my={8} />

      <NCTradeReportFaq />
    </>
  );
}

async function NCTradeReportAuthGate({
  stapleItems,
}: {
  stapleItems: Record<string, StoredItemRef>;
}) {
  let user = null;
  try {
    const auth = await getServerCurrentUser();
    user = auth.user?.banned ? null : auth.user;
  } catch {
    user = null;
  }

  return <NCTradeReportWorkbench initialUser={user} stapleItems={stapleItems} />;
}

async function loadStapleItems(): Promise<Record<string, StoredItemRef>> {
  'use cache';
  cacheLife('itemStatic');

  const dbStaples = NC_STAPLES.filter((s) => s.useDbItem);
  if (dbStaples.length === 0) return {};

  try {
    const found = await ItemService.getManyItems(
      { type: 'name', data: dbStaples.map((s) => s.itemName) },
      { intent: 'card' }
    );

    const byKey: Record<string, StoredItemRef> = {};
    for (const staple of dbStaples) {
      const item =
        found[staple.itemName] ??
        Object.values(found).find(
          (entry) => entry.name.toLowerCase() === staple.itemName.toLowerCase()
        );
      if (item) {
        byKey[staple.key] = {
          internal_id: item.internal_id,
          name: item.name,
          image: item.image.url,
          slug: item.slug,
          ncValue: item.ncValue ?? null,
        };
      }
    }
    return byKey;
  } catch {
    return {};
  }
}
