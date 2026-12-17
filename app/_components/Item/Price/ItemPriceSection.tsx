/**
 * NP Price — server orchestrator (item page).
 *
 * Initial table uses a short price summary. Chart, full history, and trade lists
 * load via Server Actions after hover/click.
 * Client shell: ItemPriceCard.tsx
 */
import { Suspense, type ReactNode } from 'react';
import { io } from 'next/cache';
import { Flex } from '@chakra-ui/react';
import { MdMoneyOff } from 'react-icons/md';
import { getFormatter, getTranslations } from 'next-intl/server';
import CardBase from '@components/Card/CardBase';
import {
  loadLastSeen,
  loadItemPriceMarkers,
  loadNPPricesSummary,
} from '@app/_components/Item/loadUtils';
import {
  countUserTradeVotes,
  getPriceStatusBase,
  toPricingInfo,
} from '@pages/api/v1/prices/[iid]/status';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { getCachedNow, getCachedTodayNST } from '@utils/getCachedNow';
import { shouldShowTradeLists } from '@utils/utils';
import type { ItemData, PriceData } from '@types';
import {
  buildLastSeenCards,
  buildLastSeenStaticCards,
  getHelpNeededData,
  getLatestPrice,
  getPreviousPrice,
  getPriceDiff,
} from '@app/_components/Item/Price/itemPriceUtils';
import {
  HelpNeeded,
  ItemPriceModalProvider,
  ItemPricePanel,
  ItemPricePanelSkeleton,
  ItemPriceTabBar,
  ItemPriceTabProvider,
  LastSeenCards,
  LastSeenHelpHeading,
  PriceChartPanel,
  PriceEmptyPanel,
  PriceStatActions,
} from '@app/_components/Item/Price/ItemPriceCard';
import ItemStatusNotice from '@app/_components/Item/ItemStatusNotice';
import UnreleasedNotice from '@app/_components/Item/Unreleased/UnreleasedNotice';
import {
  ItemPriceListsPanel,
  PriceHistoryTable,
} from '@app/_components/Item/Price/ItemPriceLazyPanels';

type ItemProps = { item: ItemData };

type ItemPriceShellProps = ItemProps & {
  prices: PriceData[];
  hasMore: boolean;
};

type ItemPriceLoadedProps = ItemProps;

type PriceTableProps = ItemPriceShellProps & { includeTradeMarkers: boolean };

function PriceTablePanel({
  item,
  prices,
  hasMore,
  includeTradeMarkers,
  t,
}: PriceTableProps & { t: Awaited<ReturnType<typeof getTranslations>> }) {
  if (!prices.length) {
    return (
      <PriceEmptyPanel
        labels={{
          noData: t('ItemPage.no-data'),
          learnHelp: t('General.learnHelp'),
        }}
      />
    );
  }

  // Lightweight fallback: a full table here would render (and hydrate) the rows twice.
  return (
    <Suspense fallback={<ItemPricePanelSkeleton />}>
      <PriceTableWithMarkers
        item={item}
        prices={prices}
        hasMore={hasMore}
        includeTradeMarkers={includeTradeMarkers}
      />
    </Suspense>
  );
}

async function PriceTableWithMarkers({
  item,
  prices,
  hasMore,
  includeTradeMarkers,
}: PriceTableProps) {
  const markers = await loadItemPriceMarkers(item.internal_id, item.firstSeen, includeTradeMarkers);

  return <PriceHistoryTable item={item} prices={prices} markers={markers} hasMore={hasMore} />;
}

async function PriceHelpBannerAsync({
  item,
  prices,
}: ItemProps & Pick<ItemPriceShellProps, 'prices'>) {
  // Pending trades change on every price/vote, so the banner must be fresh per request (not
  // cached). `io()` also keeps these uncached queries out of prerenders and runtime prefetches.
  await io();

  const [{ user }, t, now] = await Promise.all([
    getServerCurrentUser(),
    getTranslations(),
    getCachedNow(),
  ]);
  const base = await getPriceStatusBase(
    { internal_id: item.internal_id, priceAddedAt: item.price.addedAt },
    now
  );
  const userVotes = user ? await countUserTradeVotes(user.id, base.waitingVoteTradeIds) : 0;
  const helpData = getHelpNeededData(toPricingInfo(base, userVotes), getLatestPrice(prices), now);
  if (!helpData) return null;

  return (
    <HelpNeeded
      item={item}
      labels={{
        title: t('Feedback.we-need-your-help'),
        description: t('Feedback.price-update-txt'),
        priceTradeLots: helpData.needPricing
          ? t('Feedback.price-x-trade-lots', { x: helpData.needPricing })
          : null,
        voteSuggestions: helpData.needVoting
          ? t('Feedback.vote-x-suggestions', { x: helpData.needVoting })
          : null,
      }}
    />
  );
}

async function LastSeenStats({ item }: ItemProps) {
  // Dynamic hole (see loadLastSeen): the clock is read after it, so the prerender never reads it
  const lastSeen = await loadLastSeen(item.internal_id);
  const [t, format, now] = await Promise.all([getTranslations(), getFormatter(), getCachedNow()]);
  return <LastSeenCards cards={buildLastSeenCards(item, lastSeen, t, format, now)} />;
}

// --- Orchestrator ---

function ItemPriceModalShell({
  item,
  price,
  previousPrice,
  children,
}: ItemProps & { price?: PriceData; previousPrice?: PriceData; children: ReactNode }) {
  return (
    <ItemPriceModalProvider item={item} price={price} previousPrice={previousPrice}>
      {children}
    </ItemPriceModalProvider>
  );
}

async function ItemPriceTradeableCard({ item, prices, hasMore }: ItemPriceShellProps) {
  const [t, format, todayNST] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getCachedTodayNST(),
  ]);
  const shouldShowLists = shouldShowTradeLists(item, todayNST);
  const price = getLatestPrice(prices);
  const previousPrice = getPreviousPrice(prices);
  const priceDiff = getPriceDiff(prices);

  return (
    <ItemPriceModalShell item={item} price={price} previousPrice={previousPrice}>
      <CardBase color={item.color.rgb} title={t('ItemPage.price-overview')}>
        <Flex gap={3} flexFlow="column">
          <Suspense fallback={null}>
            <PriceHelpBannerAsync item={item} prices={prices} />
          </Suspense>

          <ItemPriceTabProvider defaultTab="table">
            <ItemPriceTabBar
              itemId={item.internal_id}
              shouldShowLists={shouldShowLists}
              labels={{
                table: t('ItemPage.price-history'),
                trading: t('ItemPage.selling'),
                seeking: t('ItemPage.buying'),
                chart: t('ItemPage.price-chart'),
              }}
            />

            <Flex
              flexFlow={{ base: 'column', md: 'row' }}
              alignItems={{ base: 'inherit', md: 'center' }}
              justifyContent={{ base: 'flex-start', md: 'space-around' }}
              gap={2}
            >
              <PriceStatActions
                item={item}
                inflated={price?.inflated}
                valueText={price?.value ? `${format.number(price.value)} NP` : '??? NP'}
                dateLabel={
                  price?.addedAt
                    ? format.dateTime(new Date(price.addedAt), {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                    : undefined
                }
                showNoInfo={!price?.addedAt}
                hasKnownPrice={!!price?.value}
                priceDiff={priceDiff}
                priceDiffLabel={priceDiff !== null ? `${format.number(priceDiff)} NP` : null}
                labels={{
                  inflation: t('General.inflation'),
                  noInfo: t('ItemPage.no-info'),
                  wrongPrice: t('ItemPage.wrong-price'),
                }}
              />

              <Flex flexFlow="column" width="100%" maxW="580px">
                <ItemPricePanel tab="table">
                  <PriceTablePanel
                    item={item}
                    prices={prices}
                    hasMore={hasMore}
                    includeTradeMarkers={shouldShowLists}
                    t={t}
                  />
                </ItemPricePanel>
                <ItemPricePanel tab="chart">
                  <PriceChartPanel item={item} />
                </ItemPricePanel>
                {shouldShowLists && (
                  <ItemPricePanel tab="trading">
                    <ItemPriceListsPanel itemId={item.internal_id} type="trading" />
                  </ItemPricePanel>
                )}
                {shouldShowLists && (
                  <ItemPricePanel tab="seeking">
                    <ItemPriceListsPanel itemId={item.internal_id} type="seeking" />
                  </ItemPricePanel>
                )}
              </Flex>
            </Flex>
          </ItemPriceTabProvider>

          <LastSeenHelpHeading label={t('ItemPage.seen-at')} />
          <Suspense fallback={<LastSeenCards cards={buildLastSeenStaticCards(t)} />}>
            <LastSeenStats item={item} />
          </Suspense>
        </Flex>
      </CardBase>
    </ItemPriceModalShell>
  );
}

export async function ItemPriceSection({ item }: ItemPriceLoadedProps) {
  if (item.isNC) return null;
  if (item.status?.toLowerCase() === 'no trade') {
    const t = await getTranslations();
    return (
      <CardBase color={item.color.rgb} title={t('ItemPage.price-overview')}>
        <ItemStatusNotice
          item={item}
          icon={<MdMoneyOff size={24} aria-hidden />}
          title={t('ItemPage.not-tradeable')}
          description={t('ItemPage.not-tradeable-np-text')}
        />
      </CardBase>
    );
  }

  if (item.status?.toLowerCase() === 'unreleased') {
    const t = await getTranslations();
    return (
      <CardBase color={item.color.rgb} title={t('ItemPage.price-overview')}>
        <UnreleasedNotice item={item} />
      </CardBase>
    );
  }

  const { prices, hasMore } = await loadNPPricesSummary(item.internal_id);
  return <ItemPriceTradeableCard item={item} prices={prices} hasMore={hasMore} />;
}

export default ItemPriceSection;
