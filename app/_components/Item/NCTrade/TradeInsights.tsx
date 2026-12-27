import { Badge, Flex, HStack, Link, Text } from '@chakra-ui/react';
import { MdHelp, MdInsights } from 'react-icons/md';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Link as I18nLink } from '@i18n/navigation';
import { getNCMallLink, isMallDiscounted } from '@components/Items/NCMallCard';
import { getNCMallDataDates } from '@app/_components/Item/NCMall/getNCMallDataDates';
import {
  dateMax,
  getEventItemStart,
  getTradeInsightTransitions,
  isBuyable,
  isEventActive,
  isEventRelease,
  isMallRelease,
  isStudioActive,
  isStudioAvailability,
  isStudioBeginDisplayable,
  sortTradeInsightReleases,
  type TradeInsightRelease,
} from '@app/_components/Item/NCTrade/ncTradeInsightsUtils';
import { TradeInsightsMore } from '@app/_components/Item/NCTrade/TradeInsightsMore';
import { getCachedNowUntil } from '@utils/getCachedNow';
import { getOfficialBadge } from '@utils/list/officialTaxonomy';
import type {
  InsightsResponse,
  ItemData,
  NCMallData,
  PetStyleAvailabilityData,
  UserList,
} from '@types';

const STYLING_STUDIO_URL = 'https://www.neopets.com/mall/stylingstudio/';

type Props = {
  item: ItemData;
  insights: InsightsResponse;
};

function getReleaseKey(release: TradeInsightRelease) {
  if (isStudioAvailability(release)) return `studio-${release.internal_id}`;
  if (isMallRelease(release)) return `mall-${release.internal_id}`;
  return `event-${release.internal_id}-${release.itemInfo?.[0]?.item_iid}`;
}

export async function TradeInsights({ item, insights }: Props) {
  // Exact for every active/buyable check until the next sale end, event start/end or Studio end.
  // Also warmed in preloadItemPage.ts (same key) so the prerender warming phase sees it.
  const [t, now] = await Promise.all([
    getTranslations(),
    getCachedNowUntil(getTradeInsightTransitions(insights)),
  ]);
  const releases = sortTradeInsightReleases(insights, now);

  return (
    <Flex direction="column" w="100%">
      <Flex bg="blackAlpha.300" p={2} borderRadius="xl" maxW="500px" flexFlow="column" gap={1}>
        <HStack color="whiteAlpha.700" mb={2}>
          <MdInsights size={24} />
          <Text fontSize="sm" fontWeight="bold" color="whiteAlpha.800">
            {t('ItemPage.release-history')}
          </Text>
        </HStack>
        {releases.slice(0, 2).map((release) => (
          <ReleaseRow
            key={getReleaseKey(release)}
            release={release}
            item={item}
            insights={insights}
            now={now}
          />
        ))}
        {releases.length > 2 && (
          <TradeInsightsMore
            labels={{
              showMore: t('ItemPage.show-more'),
              showLess: t('ItemPage.show-less'),
            }}
          >
            {releases.slice(2).map((release) => (
              <ReleaseRow
                key={getReleaseKey(release)}
                release={release}
                item={item}
                insights={insights}
                now={now}
              />
            ))}
          </TradeInsightsMore>
        )}
      </Flex>
    </Flex>
  );
}

type ReleaseRowProps = {
  release: TradeInsightRelease;
  item: ItemData;
  insights: InsightsResponse;
  now: number;
};

function ReleaseRow({ release, item, insights, now }: ReleaseRowProps) {
  return (
    <Flex
      bg="blackAlpha.400"
      p={2}
      borderRadius="md"
      mb={1}
      fontSize="sm"
      flexFlow="column"
      alignItems="flex-start"
      gap={1}
    >
      {isMallRelease(release) && (
        <MallReleaseCard
          release={release}
          parentData={insights.parentData}
          itemData={insights.itemData}
          item={item}
          now={now}
        />
      )}
      {isEventRelease(release) && (
        <ListReleaseCard
          release={release}
          parentData={insights.parentData}
          itemData={insights.itemData}
          item={item}
          now={now}
        />
      )}
      {isStudioAvailability(release) && <StudioReleaseCard release={release} now={now} />}
    </Flex>
  );
}

type MallReleaseCardProps = {
  release: NCMallData;
  parentData: InsightsResponse['parentData'];
  itemData: InsightsResponse['itemData'];
  item: ItemData;
  now: number;
};

async function MallReleaseCard({ release, parentData, itemData, item, now }: MallReleaseCardProps) {
  const t = await getTranslations();
  const format = await getFormatter();
  const isLE = parentData[release.item_iid]?.isLE ?? false;
  const capItem = itemData[release.item_iid.toString()];
  const isDirect = release.item_iid === item.internal_id;
  const isDiscounted = isMallDiscounted(release, now);
  const buyable = isBuyable(release, now);

  const hasDiscountPrice = !!(
    release.discountPrice &&
    release.discountPrice >= 0 &&
    release.discountBegin &&
    release.discountEnd
  );

  const { startDate, endDate, discountBegin, discountEnd } = getNCMallDataDates({
    saleBegin: release.saleBegin,
    saleEnd: release.saleEnd,
    discountBegin: release.discountBegin,
    discountEnd: release.discountEnd,
    active: release.active,
    updatedAt: release.updatedAt,
    firstSeen: item.firstSeen,
  });

  const discountTooltip =
    hasDiscountPrice && discountBegin != null && discountEnd != null
      ? await getDiscountTooltipLabel(discountBegin, discountEnd)
      : null;

  return (
    <>
      <HStack>
        {buyable && <Badge colorPalette="yellow">{t('ItemPage.buyable-now')}</Badge>}
        {!isDirect && (
          <Badge colorPalette={isLE ? 'green' : 'gray'}>{isLE ? 'LE' : 'Cap'} Prize</Badge>
        )}
        <Badge
          colorPalette="purple"
          textDecoration={
            (buyable && isDiscounted) || (!buyable && hasDiscountPrice) ? 'line-through' : undefined
          }
        >
          {release.price > 0 && `${format.number(release.price)} NC`}
          {release.price === 0 && t('ItemPage.free')}
        </Badge>
        {hasDiscountPrice && release.discountPrice != null && discountTooltip && (
          <Badge colorPalette="orange" title={discountTooltip} cursor="help">
            {release.discountPrice > 0
              ? `${format.number(release.discountPrice)} NC`
              : t('ItemPage.free')}
            <MdHelp
              size={12}
              style={{ display: 'inline', marginLeft: '4px', verticalAlign: 'middle' }}
            />
          </Badge>
        )}
      </HStack>
      <Text>
        {isDirect && (
          <Link
            href={getNCMallLink(item)}
            target="_blank"
            rel="noreferrer"
            data-umami-event="nc-insights"
            data-umami-event-label="nc-mall-link"
          >
            {t('Owls.direct-purchase')}
          </Link>
        )}
        {!isDirect && capItem && (
          <Link asChild>
            <I18nLink
              href={`/item/${capItem.slug}`}
              prefetch={false}
              data-umami-event="nc-insights"
              data-umami-event-label="openable-parent"
            >
              {capItem.name}
            </I18nLink>
          </Link>
        )}
      </Text>
      <Text fontSize="xs" color="whiteAlpha.700">
        {format.dateTime(new Date(startDate ?? 0), { dateStyle: 'medium' })}{' '}
        {endDate && <> - {format.dateTime(new Date(endDate), { dateStyle: 'medium' })}</>}
      </Text>
    </>
  );
}

async function getDiscountTooltipLabel(discountBegin: number, discountEnd: number) {
  const t = await getTranslations();
  const format = await getFormatter();

  const startDate = format.dateTime(new Date(discountBegin), { dateStyle: 'medium' });
  const endDate = format.dateTime(new Date(discountEnd), { dateStyle: 'medium' });
  const isSame = startDate === endDate;

  if (isSame) {
    return t('ItemPage.discounted-on-x', { x: startDate });
  }

  return t('ItemPage.discounted-from-x-to-y', { x: startDate, y: endDate });
}

type ListReleaseCardProps = {
  release: UserList;
  parentData: InsightsResponse['parentData'];
  itemData: InsightsResponse['itemData'];
  item: ItemData;
  now: number;
};

async function ListReleaseCard({ release, parentData, itemData, item, now }: ListReleaseCardProps) {
  const t = await getTranslations();
  const format = await getFormatter();
  const isActive = isEventActive(release, now);
  const badge = getOfficialBadge(release);
  const releaseItem = release.itemInfo?.[0];
  // the list item is either this item or one of its parents (e.g. a capsule)
  const parentIid =
    releaseItem && releaseItem.item_iid !== item.internal_id ? releaseItem.item_iid : null;
  const capItem = parentIid ? itemData[parentIid.toString()] : undefined;
  const isLE = parentIid ? (parentData[parentIid]?.isLE ?? false) : false;
  const seriesStart =
    getEventItemStart(release) ||
    dateMax(new Date(release.seriesStart || 0), new Date((capItem ?? item).firstSeen || 0));
  const seriesEnd = releaseItem?.seriesEnd || release.seriesEnd;

  return (
    <>
      <HStack>
        {isActive && <Badge colorPalette="yellow">{t('ItemPage.buyable-now')}</Badge>}
        {parentIid && (
          <Badge colorPalette={isLE ? 'green' : 'gray'}>{isLE ? 'LE' : 'Cap'} Prize</Badge>
        )}
        {badge && <Badge colorPalette="orange">{badge}</Badge>}
      </HStack>
      {capItem && (
        <Text>
          <Link asChild>
            <I18nLink
              href={`/item/${capItem.slug}`}
              prefetch={false}
              data-umami-event="nc-insights"
              data-umami-event-label="nc-list-parent"
            >
              {capItem.name}
            </I18nLink>
          </Link>
        </Text>
      )}
      {!capItem && (
        <Text>
          <Link asChild>
            <I18nLink
              href={`/lists/official/${release.slug}`}
              prefetch={false}
              data-umami-event="nc-insights"
              data-umami-event-label="nc-list"
            >
              {release.name}
            </I18nLink>
          </Link>
        </Text>
      )}
      <Text fontSize="xs" color="whiteAlpha.700">
        {format.dateTime(new Date(seriesStart ?? 0), { dateStyle: 'medium' })}
        {seriesEnd && <> - {format.dateTime(new Date(seriesEnd), { dateStyle: 'medium' })}</>}
      </Text>
    </>
  );
}

type StudioReleaseCardProps = {
  release: PetStyleAvailabilityData;
  now: number;
};

async function StudioReleaseCard({ release, now }: StudioReleaseCardProps) {
  const t = await getTranslations();
  const format = await getFormatter();
  const isActive = isStudioActive(release, now);
  const showBegin = isStudioBeginDisplayable(release.availableBegin);
  const hasEnd = !!release.availableEnd;
  const showDates = showBegin || hasEnd;

  return (
    <>
      <HStack>
        {isActive && <Badge colorPalette="yellow">{t('ItemPage.buyable-now')}</Badge>}
      </HStack>
      <Text>
        <Link
          href={STYLING_STUDIO_URL}
          target="_blank"
          rel="noreferrer"
          data-umami-event="nc-insights"
          data-umami-event-label="styling-studio"
        >
          {t('ItemPage.styling-studio')}
        </Link>
      </Text>
      {showDates && (
        <Text fontSize="xs" color="whiteAlpha.700">
          {showBegin && format.dateTime(new Date(release.availableBegin!), { dateStyle: 'medium' })}
          {!showBegin && hasEnd && t('ItemPage.unknown-date')}
          {hasEnd && (
            <> - {format.dateTime(new Date(release.availableEnd!), { dateStyle: 'medium' })}</>
          )}
        </Text>
      )}
    </>
  );
}

export default TradeInsights;
