import { Box } from '@chakra-ui/react';
import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { getStaticAppMetadata } from '@app/utils/appPage';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import { SetMainColor } from '@components/Layout/SetMainColor';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { routing } from '@utils/locales';
import { buildSignedInDashboardData } from './buildRestockDashboardPageProps';
import { RestockDashboardData } from './RestockDashboardData';
import { RestockDashboardEmpty } from './RestockDashboardEmpty';
import { RestockDashboardToolbar } from './RestockDashboardToolbar';

const mainColor = '#66bf9cb8';

export const viewport: Viewport = {
  themeColor: '#66bf9c',
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return getStaticAppMetadata({
    title: t('Restock.neopets-restock-dashboard'),
    description: t('Restock.restock-dashboard-desc'),
    pathname: '/restock/dashboard',
  });
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default function RestockDashboardPage() {
  return (
    <>
      <SetMainColor color={mainColor} />
      <Box
        position="absolute"
        h="75vh"
        left="0"
        width="100%"
        bgGradient="linear-gradient(to top, rgba(0, 0, 0, 0) 0, rgba(121, 219, 175, .7) 70%)"
        zIndex={-1}
      />
      <Suspense fallback={<AppServerLayoutSkeleton />}>
        <RestockDashboardServerView />
      </Suspense>
    </>
  );
}

async function RestockDashboardServerView() {
  const { user } = await getServerCurrentUser();

  if (!user) {
    return <RestockDashboardEmpty isLoggedIn={false} />;
  }

  const { filter, currentStats, pastSummary, availableShopIds, summaryStats, tip } =
    await buildSignedInDashboardData(user);

  return (
    <>
      <RestockDashboardToolbar
        filter={filter}
        availableShopIds={availableShopIds}
        summaryStats={summaryStats}
      />
      {currentStats ? (
        <RestockDashboardData
          sessionStats={currentStats}
          pastSessionStats={pastSummary}
          tip={tip}
        />
      ) : (
        <RestockDashboardEmpty isLoggedIn hasNoSessionsInPeriod filter={filter} />
      )}
    </>
  );
}
