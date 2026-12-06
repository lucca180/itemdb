import { Flex, Heading, HStack, Link, Separator, SimpleGrid, Text } from '@chakra-ui/react';
import { getFormatter, getTranslations } from 'next-intl/server';
import FeedbackButton from '@components/Feedback/FeedbackButton';
import RestockItem from '@components/Hubs/Restock/RestockItemCard';
import { ShopRankingTab } from '@components/Hubs/Restock/ShopRankingTab';
import { StatsCard } from '@components/Hubs/Restock/StatsCard';
import ItemCardV2 from '@components/Items/v2/ItemCardV2';
import MainLink from '@components/Utils/MainLink';
import {
  RestockDashboardTabs,
  RestockProfitDiffBadge,
  RestockScriptCTA,
} from './RestockDashboardClientBits';
import type {
  DashboardTip,
  RestockDashboardStats,
  RestockPastSummary,
  RestockStatsSummary,
} from './types';

export type RestockDashboardDataProps = {
  sessionStats: RestockDashboardStats;
  pastSessionStats: RestockPastSummary | null;
  tip: DashboardTip;
};

function formatIntervalServer(
  t: Awaited<ReturnType<typeof getTranslations>>,
  ms: number,
  options?: { long?: boolean; precision?: number }
) {
  const long = Boolean(options?.long).toString();
  const precision = options?.precision;

  if (ms < 60 * 1000) {
    const val = !precision ? Math.round(ms / 1000) : (ms / 1000).toFixed(precision);
    return t('General.x-seconds', { x: val.toString(), long });
  }
  if (ms < 60 * 60 * 1000) {
    const val = !precision ? Math.round(ms / 60000) : (ms / 60000).toFixed(precision);
    return t('General.x-minutes', { x: val, long });
  }
  if (ms < 24 * 60 * 60 * 1000) {
    const val = !precision ? Math.round(ms / 3600000) : (ms / 3600000).toFixed(precision);
    return t('General.x-hours', { x: val, long });
  }
  const val = !precision ? Math.round(ms / 86400000) : (ms / 86400000).toFixed(precision);
  return t('General.x-days', { x: val, long });
}

function computePrimaryDiff(
  sessionStats: RestockDashboardStats,
  pastSessionStats: RestockPastSummary | null
) {
  if (!pastSessionStats) return null;

  if (sessionStats.estProfit && pastSessionStats.estProfit) {
    const diff = sessionStats.estProfit - pastSessionStats.estProfit;
    return {
      diffPercentage: Math.abs(diff / pastSessionStats.estProfit) * 100,
      isPositive: diff > 0,
    };
  }

  if (pastSessionStats.estRevenue) {
    const diff = sessionStats.estRevenue - pastSessionStats.estRevenue;
    return {
      diffPercentage: Math.abs(diff / pastSessionStats.estRevenue) * 100,
      isPositive: diff > 0,
    };
  }

  return null;
}

export async function RestockDashboardData({
  sessionStats,
  pastSessionStats,
  tip,
}: RestockDashboardDataProps) {
  const [t, formatter] = await Promise.all([getTranslations(), getFormatter()]);

  const activeDiff = computePrimaryDiff(sessionStats, pastSessionStats);
  const formattedDuration = formatIntervalServer(t, sessionStats.durationCount, { long: true });

  // Strip item lists and shopRanking before crossing into the StatsCard client boundary.
  const statsSummary: RestockStatsSummary = {
    startDate: sessionStats.startDate,
    endDate: sessionStats.endDate,
    durationCount: sessionStats.durationCount,
    mostPopularShop: sessionStats.mostPopularShop,
    totalSessions: sessionStats.totalSessions,
    mostExpensiveBought: sessionStats.mostExpensiveBought,
    mostExpensiveLost: sessionStats.mostExpensiveLost,
    totalRefreshes: sessionStats.totalRefreshes,
    totalSpent: sessionStats.totalSpent,
    estProfit: sessionStats.estProfit,
    totalHaggled: sessionStats.totalHaggled,
    totalLost: sessionStats.totalLost,
    totalBought: sessionStats.totalBought,
    estRevenue: sessionStats.estRevenue,
    avgRefreshTime: sessionStats.avgRefreshTime,
    avgReactionTime: sessionStats.avgReactionTime,
    totalClicks: sessionStats.totalClicks,
    fastestBuy: sessionStats.fastestBuy,
    favoriteItem: sessionStats.favoriteItem,
    unknownPrices: sessionStats.unknownPrices,
  };

  const restocksGrid = sessionStats.hottestRestocks.map((item, i) => (
    <ItemCardV2 uniqueID="hottest-restock" disablePrefetch item={item} key={i} />
  ));

  const lossesPanel =
    sessionStats.hottestLost.length > 0 ? (
      sessionStats.hottestLost.map((lost, i) => (
        <RestockItem
          disablePrefetch
          item={lost.item}
          clickData={lost.click}
          restockItem={lost.restockItem}
          key={i}
        />
      ))
    ) : (
      <Text fontSize={'xs'} color="gray.400">
        {t('Restock.you-didnt-lose-anything-youre-awesome')}
      </Text>
    );

  const baitsPanel =
    sessionStats.worstBaits.length > 0 ? (
      sessionStats.worstBaits.map((bait, i) => (
        <RestockItem
          disablePrefetch
          item={bait.item}
          clickData={bait.click}
          restockItem={bait.restockItem}
          key={i}
        />
      ))
    ) : (
      <Text fontSize={'xs'} color="gray.400">
        {t('Restock.you-didnt-fall-for-any-bait-items')}
      </Text>
    );

  return (
    <>
      <Flex
        mb={8}
        mt={{ base: 8, md: 1 }}
        gap={4}
        justifyContent={'space-between'}
        alignItems={'center'}
        flexWrap={'wrap'}
      >
        <Flex flexFlow="column" gap={2}>
          <Heading size="md" color="green.100">
            {t('Restock.your-estimate-profit')}
          </Heading>
          <HStack>
            <Heading
              size="3xl"
              filter={'drop-shadow(0 0 5px rgba(0, 0, 0, 0.4))'}
              color="green.200"
            >
              {formatter.number(sessionStats.estProfit ?? sessionStats.estRevenue)} NP
            </Heading>
            {activeDiff && pastSessionStats && (
              <RestockProfitDiffBadge
                isPositive={activeDiff.isPositive}
                diffPercentageLabel={`${activeDiff.diffPercentage.toFixed(0)}%`}
                tooltipText={t('Restock.from-x-with-y-items', {
                  0: formatter.number(pastSessionStats.estProfit ?? pastSessionStats.estRevenue),
                  1: pastSessionStats.totalBoughtCount,
                })}
              />
            )}
          </HStack>
          <HStack mt={3} fontSize={'sm'} fontWeight={'500'} color="green.100" flexWrap={'wrap'}>
            <Flex py={2} px={4} bg={'blackAlpha.500'} borderRadius={'3xl'}>
              {t('Restock.x-items-bought', {
                0: formatter.number(sessionStats.totalBought.count),
              })}
            </Flex>
            <Flex py={2} px={4} bg={'blackAlpha.500'} borderRadius={'3xl'}>
              {t('Restock.x-np-spent', {
                0: formatter.number(sessionStats.totalSpent ?? 0),
              })}
            </Flex>
            <Flex
              py={2}
              px={5}
              bg={'blackAlpha.500'}
              borderRadius={'3xl'}
              textTransform={'capitalize'}
            >
              {t.rich('Restock.x-time-restocking', {
                Val: () => formattedDuration,
              })}
            </Flex>
          </HStack>
        </Flex>
        <RestockScriptCTA
          title={t('Restock.dashboard-script-cta-title')}
          text={t.rich('Restock.dashboard-script-cta-text', {
            b: (chunk) => <b>{chunk}</b>,
          })}
          installNowLabel={t('Restock.install-now')}
          learnMoreLabel={t('General.learn-more')}
        />
      </Flex>
      <Separator />
      <SimpleGrid mt={3} columns={[2, 2, 2, 4, 4]} gap={[2, 3]}>
        <StatsCard type="reactionTime" session={statsSummary} pastSession={pastSessionStats} />
        <StatsCard type="fastestBuy" session={statsSummary} pastSession={pastSessionStats} />
        <StatsCard type="successRate" session={statsSummary} pastSession={pastSessionStats} />
        <StatsCard type="refreshTime" session={statsSummary} pastSession={pastSessionStats} />
        <StatsCard type="bestBuy" session={statsSummary} pastSession={pastSessionStats} />
        <StatsCard
          type="clickedAndLost"
          hideOnMisses
          session={statsSummary}
          pastSession={pastSessionStats}
        />
        <StatsCard
          type="worstClickedAndLost"
          hideOnMisses
          session={statsSummary}
          pastSession={pastSessionStats}
        />
        <StatsCard type="favoriteBuy" session={statsSummary} pastSession={pastSessionStats} />
      </SimpleGrid>
      <Text textAlign={'center'} fontSize="xs" color="whiteAlpha.600" mt={6}>
        {t('General.tip')}:{' '}
        {t.rich('Search.' + tip.tag, {
          Link: (chunk) => (
            <Link asChild color="whiteAlpha.800">
              <MainLink href={tip.href + '?utm_content=site-tip'} target="_blank" prefetch={false}>
                {chunk}
              </MainLink>
            </Link>
          ),
        })}
      </Text>
      <Flex mt={6} w="100%" gap={3} flexFlow={['column', 'column', 'row']}>
        <Flex flexFlow={'column'} textAlign={'center'} gap={3} flex={1}>
          <Heading size="md">{t('Restock.hottest-buys')}</Heading>
          <Flex gap={3} flexFlow="column" justifyContent={'center'}>
            {sessionStats.hottestBought.map((bought, i) => (
              <RestockItem
                disablePrefetch
                item={bought.item}
                clickData={bought.click}
                restockItem={bought.restockItem}
                key={i}
              />
            ))}
          </Flex>
        </Flex>
        <Flex flexFlow={'column'} textAlign={'center'} gap={3} flex={1}>
          <RestockDashboardTabs
            labels={{
              restocks: t('Restock.hottest-restocks'),
              losses: t('Restock.worst-losses'),
              baits: t('Restock.worst-baits'),
              shops: t('Restock.shop-ranking'),
            }}
            restocksGrid={restocksGrid}
            lossesPanel={lossesPanel}
            baitsPanel={baitsPanel}
            shopsPanel={<ShopRankingTab shopRanking={sessionStats.shopRanking} />}
          />
        </Flex>
      </Flex>
      <Flex mt={6} flexFlow="column" justifyContent={'center'} alignItems={'center'} gap={2}>
        <Text fontSize={'xs'} color="gray.400">
          {t('Restock.all-values-are-based-on-current-itemdbs-price')}
        </Text>
        <FeedbackButton />
      </Flex>
    </>
  );
}
