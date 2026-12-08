import type { Metadata } from 'next';
import Color from 'color';
import { Fragment, Suspense } from 'react';
import { Flex, Grid, Heading, Skeleton } from '@chakra-ui/react';
import { HomeHero } from '@components/Home/HomeHero';
import { SetMainColor } from '@components/Layout/SetMainColor';
import { getItemDbCanonical, normalizeItemDbLocale } from '@app/utils/appPage';
import { getDefaultSEO } from '@utils/SEO';
import {
  FeaturedListsHomeCard,
  LeavingNcMallHomeCard,
  LatestItemsHomeCard,
  RainbowPoolHomeCard,
  TrendingItemsHomeCard,
  LatestNcMallHomeCard,
  WinterStarlightCelebrationHomeCard,
} from '@app/_components/Home/Cards/HomeServerCards';
import { NewItemsCountSection } from '@app/_components/Home/Cards/NewItemsCountSection';
import { LatestArticlesSection } from '@app/_components/Home/Sections/LatestArticlesSection';
import { LatestPricesSection } from '@app/_components/Home/Sections/LatestPricesSection';
import StatsCard, { StatsCardLoading } from '@app/_components/Home/Cards/StatsCard';
import { HomePageShell } from '@app/_components/Home/HomePageShell';
import { HomeTeaser } from '@app/_components/Home/HomeTeaser';
import { getTranslations } from 'next-intl/server';
import { routing } from '@i18n/routing';

const mainColor = Color('#4A5568').alpha(0.9).hexa();

type HomePageProps = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: HomePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations();
  const normalizedLocale = normalizeItemDbLocale(locale);
  const canonical = getItemDbCanonical('/', normalizedLocale);
  const description = t('HomePage.seo-description');
  const defaultSeo = getDefaultSEO(locale);

  return {
    title: defaultSeo.defaultTitle,
    description,
    alternates: {
      canonical,
      languages: {
        en: getItemDbCanonical('/', 'en'),
        pt: getItemDbCanonical('/', 'pt'),
      },
    },
    openGraph: {
      type: 'website',
      url: canonical,
      title: defaultSeo.defaultTitle,
      description,
      siteName: defaultSeo.openGraph?.siteName,
      locale: defaultSeo.openGraph?.locale,
      images: defaultSeo.openGraph?.images?.map((image) => ({
        url: image.url,
        width: image.width ?? undefined,
        height: image.height ?? undefined,
        alt: image.alt ?? undefined,
      })),
    },
    twitter: {
      card: 'summary',
      site: defaultSeo.twitter?.site,
      title: defaultSeo.defaultTitle,
      description,
    },
  };
}

export default function HomePage() {
  return (
    <>
      <SetMainColor color={mainColor} />
      <HomePageShell
        aboveLogo={
          <Suspense fallback={null}>
            <HomeTeaser />
          </Suspense>
        }
      >
        <Suspense
          fallback={
            <Skeleton
              mt={4}
              h="1rem"
              w={{ base: '80%', md: '420px' }}
              maxW="500px"
              borderRadius="md"
            />
          }
        >
          <HomeHeroTitles />
        </Suspense>
      </HomePageShell>
      <Suspense fallback={<HomeSectionsFallback />}>
        <HomePageSections />
      </Suspense>
    </>
  );
}

async function HomeHeroTitles() {
  const t = await getTranslations();

  return (
    <HomeHero
      title={t('HomePage.title')}
      highlightQuery={t('HomePage.open-source')}
      safetyLinkLabel={t('HomePage.is-it-safe')}
      omitLogo
    />
  );
}

async function HomePageSections() {
  const t = await getTranslations();

  return (
    <Flex mt={8} gap={8} flexDirection="column">
      <LatestPricesSection title={t('HomePage.latest-prices')} />
      <WinterStarlightCelebrationHomeCard />
      <NewItemsCountSection />
      <Grid
        templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(3, minmax(0, 1fr))' }}
        gap={{ base: 4, xl: 8 }}
        justifyItems="center"
      >
        <Fragment key="latest-items-card">
          <LatestItemsHomeCard />
        </Fragment>
        <Fragment key="trending-items-card">
          <TrendingItemsHomeCard />
        </Fragment>
        <Fragment key="latest-nc-mall-card">
          <LatestNcMallHomeCard />
        </Fragment>
      </Grid>
      <FeaturedListsHomeCard />
      <Flex direction={{ base: 'column', lg: 'row' }} gap={{ base: 4, xl: 8 }}>
        <LeavingNcMallHomeCard />
        <RainbowPoolHomeCard />
      </Flex>
      <Flex direction={{ base: 'column', lg: 'row' }} mt={2} gap={{ base: 8, lg: 3 }}>
        <Flex direction="column" flex={1} alignItems="center">
          <Heading as="h2" size="md" lineHeight="1.2" mb={{ base: 5, lg: 0 }}>
            {t('HomePage.stats')}
          </Heading>
          <Suspense
            fallback={
              <StatsCardLoading
                itemsInDbLabel={t('BetaStats.items-in-db')}
                completeItemsLabel={t('BetaStats.complete-items')}
                processQueueLabel={t('BetaStats.process-queue')}
                tradePricingQueueLabel={t('BetaStats.trade-pricing-queue')}
                feedbackVotingQueueLabel={t('BetaStats.feedback-voting-queue')}
              />
            }
          >
            <StatsCard />
          </Suspense>
        </Flex>
        <LatestArticlesSection title={t('HomePage.latest-articles')} />
      </Flex>
    </Flex>
  );
}

function HomeSectionsFallback() {
  return (
    <Flex mt={8} gap={8} flexDirection="column" aria-hidden="true">
      <LatestPricesSection title="" />
      <NewItemsCountSection />
      <Grid
        templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(3, minmax(0, 1fr))' }}
        gap={{ base: 4, xl: 8 }}
        justifyItems="center"
      >
        <LatestItemsHomeCard />
        <TrendingItemsHomeCard />
        <LatestNcMallHomeCard />
      </Grid>
    </Flex>
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
