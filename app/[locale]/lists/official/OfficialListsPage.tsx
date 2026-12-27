import { Suspense } from 'react';
import { Flex, Heading, Link, Separator, SimpleGrid, Skeleton, Text } from '@chakra-ui/react';
import { OFFICIAL_CRITERIA_URL } from '@utils/list/officialListLinks';
import HeaderCard from '@components/Card/HeaderCard';
import MainLink from '@components/Utils/MainLink';
import { BreadcrumbsView } from '@components/Breadcrumbs/BreadcrumbsView';
import { getTranslations } from 'next-intl/server';
import { getCachedTodayNST } from '@utils/getCachedNow';
import { nstMsToYmd } from '@app/[locale]/lists/official/_categories/featuredEvent';
import { loadOfficialAllLists, loadOfficialTrendingLists } from './loadOfficialLists';
import { OfficialListsPageClient } from './OfficialListsPageClient';

type OfficialListsHeaderProps = {
  locale: string;
};

async function OfficialListsHeader({ locale }: OfficialListsHeaderProps) {
  const t = await getTranslations();

  return (
    <HeaderCard
      image={{
        src: 'https://images.neopets.com/games/tradingcards/premium/0911.gif',
        alt: 'grundo warehouse thumbnail',
      }}
      imagePriority
      color="#4962ec"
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
              name: t('General.official-lists'),
              item: '/lists/official',
            },
          ]}
        />
      }
    >
      <Heading as="h1" size="lg">
        {t('General.official-lists')}
      </Heading>
      <Text fontSize={{ base: 'sm', md: undefined }}>
        {t.rich('Lists.officialList-subheader', {
          br: () => <br />,
          Link: (chunk) => (
            <Link asChild color="whiteAlpha.900" fontWeight="bold">
              <MainLink
                href={OFFICIAL_CRITERIA_URL}
                trackEvent="official-criteria-cta"
                trackEventLabel="official-header"
              >
                {chunk}
              </MainLink>
            </Link>
          ),
        })}
      </Text>
    </HeaderCard>
  );
}

export function OfficialListsHubSkeleton() {
  return (
    <Flex flexFlow="column" gap={4}>
      <Skeleton h="54px" borderRadius="xl" />
      <Flex flexFlow="column" gap={3} bg="blackAlpha.500" p={4} borderRadius="md">
        <Skeleton h="28px" w="200px" />
        <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap={3}>
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} h="120px" borderRadius="md" />
          ))}
        </SimpleGrid>
      </Flex>
    </Flex>
  );
}

type OfficialListsContentProps = {
  initialCat?: string;
  canEdit: boolean;
  initialApplyOpen?: boolean;
};

async function OfficialListsContent({
  initialCat,
  canEdit,
  initialApplyOpen,
}: OfficialListsContentProps) {
  // Only await fast DB/cache data so tabs, search, featured event, guides and all 815 lists
  // render immediately even on a cold Umami cache. Trending streams in via its own Suspense.
  const [todayNST, { allLists }] = await Promise.all([getCachedTodayNST(), loadOfficialAllLists()]);
  const todayYmd = nstMsToYmd(todayNST);
  const trendingListsPromise = loadOfficialTrendingLists().catch(() => []);

  return (
    <OfficialListsPageClient
      key={initialCat ?? 'all'}
      allLists={allLists}
      trendingListsPromise={trendingListsPromise}
      todayYmd={todayYmd}
      canEdit={canEdit}
      initialCat={initialCat}
      initialApplyOpen={initialApplyOpen}
    />
  );
}

type OfficialListsPageBodyProps = {
  locale: string;
  initialCat?: string;
  canEdit: boolean;
  /** `?apply` opens the apply modal on load (linked from the "make your list official" CTAs). */
  initialApplyOpen?: boolean;
};

export async function OfficialListsPageBody({
  locale,
  initialCat,
  canEdit,
  initialApplyOpen,
}: OfficialListsPageBodyProps) {
  return (
    <>
      <OfficialListsHeader locale={locale} />
      <Separator mb={4} />
      <Suspense fallback={<OfficialListsHubSkeleton />}>
        <OfficialListsContent
          initialCat={initialCat}
          canEdit={canEdit}
          initialApplyOpen={initialApplyOpen}
        />
      </Suspense>
    </>
  );
}
