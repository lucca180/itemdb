import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { HOME_TAG_DRIVEN_LIFE, HOME_TRENDING_LIFE } from '@app/_components/Home/homeCacheLife';
import { cacheLifeUntil, getCachedTodayNST } from '@utils/getCachedNow';
import { getNextNSTDayStart } from '@utils/utils';
import { getFormatter, getTranslations } from 'next-intl/server';
import { getTrendingLists } from '@pages/api/v1/beta/trending';
import { ItemService } from '@services/ItemService';
import { loadRecentlyReleasedCombos } from '@app/server/rainbowPool';
import { HomeCard } from '@components/Card/HomeCard';
import {
  BirthdayHomeCard,
  FeaturedEventHomeBanner,
  HorizontalHomeCard,
  WinterStarlightHomeCard,
} from '@components/Card/HorizontalHomeCard';
import { FeaturedListsGrid } from '@components/Home/FeaturedListsGrid';
import { ComboTile } from '@app/[locale]/rainbow-pool/components/ComboTile';
import type { UserList } from '@types';
import { getOfficialCategory } from '@app/[locale]/lists/official/_categories';
import {
  getActiveFeaturedEvent,
  nstMsToYmd,
} from '@app/[locale]/lists/official/_categories/featuredEvent';
import { resolveCategory } from '@app/[locale]/lists/official/_categories/resolve';
import {
  loadActiveFeaturedEvent,
  loadOfficialCategoryLists,
  loadOfficialListPageviews,
} from '@app/[locale]/lists/official/loadOfficialLists';

async function getCachedLatestItems() {
  'use cache';
  cacheTag('home-latest-items');
  cacheLife(HOME_TAG_DRIVEN_LIFE);
  return ItemService.getLatest(20, true).catch(() => []);
}

/**
 * The mall sync revalidates `home-latest-nc-mall` when stock or prices change. The query also
 * drops sales whose `saleEnd` passed, and sales end at 23:59 NST: cache until NST midnight.
 */
function cacheMallUntilNSTMidnight() {
  const now = Date.now();
  cacheLifeUntil(getNextNSTDayStart(now), now);
}

async function getCachedLatestNcMallItems() {
  'use cache';
  cacheTag('home-latest-nc-mall');
  cacheMallUntilNSTMidnight();
  return ItemService.getMall(20).catch(() => []);
}

async function getCachedLeavingNcMallItems() {
  'use cache';
  cacheTag('home-latest-nc-mall');
  cacheMallUntilNSTMidnight();
  return ItemService.getMall(12, true).catch(() => []);
}

async function getCachedTrendingItems() {
  'use cache';
  cacheTag('home-trending-items');
  cacheLife(HOME_TRENDING_LIFE);
  return ItemService.getTrending(20).catch(() => []);
}

const BIRTHDAY_CATEGORY = 'neopets-anniversary';
const BIRTHDAY_YEAR = 2026;
const WINTER_STARLIGHT_CATEGORY = 'winter-starlight-celebration';
const WINTER_STARLIGHT_YEAR = 2026;

async function getCachedFeaturedLists(excludeIds: number[]) {
  'use cache';
  cacheTag('home-trending-lists');
  cacheLife(HOME_TRENDING_LIFE);
  return getTrendingLists(3, excludeIds).catch(() => []);
}

/**
 * Every list of the event on the home banner, so Featured Lists doesn't repeat them. Sorted: the
 * ids are a cache key, and the event orders its lists by views.
 */
async function getActiveEventListIds(): Promise<number[]> {
  const todayYmd = nstMsToYmd(await getCachedTodayNST());
  if (!getActiveFeaturedEvent(todayYmd)?.home) return [];

  const data = await loadActiveFeaturedEvent(todayYmd);
  return (data?.lists ?? []).map((list) => list.internal_id).sort((a, b) => a - b);
}

/**
 * An event category's lists for `year`, most viewed first (Umami, last 5 days). Built from the
 * category page data, so lists created today show up before they have pageviews. Empty until the
 * category has a list for `year`.
 */
async function getCachedEventEditionLists(categorySlug: string, year: number) {
  'use cache';
  cacheTag('home-event-card-lists');
  cacheLife(HOME_TRENDING_LIFE);

  try {
    const category = getOfficialCategory(categorySlug);
    if (!category) return [];
    const [lists, pageviews] = await Promise.all([
      loadOfficialCategoryLists(categorySlug),
      loadOfficialListPageviews(),
    ]);
    const resolved = resolveCategory(category, lists, pageviews);
    if (resolved.type !== 'editions' || resolved.latest?.year !== year) return [];
    const views = (l: UserList) => pageviews[(l.slug ?? '').toLowerCase()] ?? 0;
    // Stable sort: lists without views keep the category's edition order.
    return [...resolved.latest.lists].sort((a, b) => views(b) - views(a));
  } catch {
    return [];
  }
}

export function LatestItemsHomeCard() {
  return (
    <Suspense
      fallback={
        <HomeCard
          title="Latest Discoveries"
          color="#e7db7a"
          image={'/icons/discoveries.png'}
          isLoading
        />
      }
    >
      <LatestItemsHomeCardContent />
    </Suspense>
  );
}

async function LatestItemsHomeCardContent() {
  const t = await getTranslations();
  const items = await getCachedLatestItems();

  return (
    <HomeCard
      utm_content="latest-items"
      href="/search?s=&sortBy=added&sortDir=desc"
      color="#e7db7a"
      image={'/icons/discoveries.png'}
      items={items}
      title={t('HomePage.latest-discoveries')}
    />
  );
}

export function TrendingItemsHomeCard() {
  return (
    <Suspense
      fallback={
        <HomeCard
          title="Trending Items"
          color="#AE445A"
          image={'/icons/trending-items.png'}
          isLoading
        />
      }
    >
      <TrendingItemsHomeCardContent />
    </Suspense>
  );
}

async function TrendingItemsHomeCardContent() {
  const t = await getTranslations();
  const items = await getCachedTrendingItems();

  return (
    <HomeCard
      utm_content="trending-items"
      color="#AE445A"
      title={t('HomePage.trending-items')}
      image={'/icons/trending-items.png'}
      items={items}
    />
  );
}

export async function FeaturedListsHomeCard() {
  const t = await getTranslations();
  return (
    <Suspense
      fallback={
        <HorizontalHomeCard
          color="#4A5568"
          image="https://images.neopets.com/themes/h5/newyears/images/transferlog-icon.png"
          title={t('HomePage.featured-lists')}
          viewAllLink="/lists/official"
          viewAllText={t('General.view-all')}
          utm_content="featured-lists"
        />
      }
    >
      <FeaturedListsHomeCardContent />
    </Suspense>
  );
}

async function FeaturedListsHomeCardContent() {
  const t = await getTranslations();
  const lists = await getCachedFeaturedLists(await getActiveEventListIds());

  return (
    <HorizontalHomeCard
      color="#4A5568"
      image="https://images.neopets.com/themes/h5/newyears/images/transferlog-icon.png"
      title={t('HomePage.featured-lists')}
      viewAllLink="/lists/official"
      viewAllText={t('General.view-all')}
      utm_content="featured-lists"
    >
      <FeaturedListsGrid lists={lists} />
    </HorizontalHomeCard>
  );
}

export function BirthdayCelebrationHomeCard() {
  return (
    <Suspense fallback={<BirthdayHomeCard>{null}</BirthdayHomeCard>}>
      <BirthdayCelebrationHomeCardContent />
    </Suspense>
  );
}

async function BirthdayCelebrationHomeCardContent() {
  const lists = await getCachedEventEditionLists(BIRTHDAY_CATEGORY, BIRTHDAY_YEAR);
  if (!lists.length) return null;

  return (
    <BirthdayHomeCard>
      <FeaturedListsGrid lists={lists.slice(0, 3)} utmContent="birthday-lists" isSmall />
    </BirthdayHomeCard>
  );
}

export async function ActiveEventHomeCard() {
  const todayYmd = nstMsToYmd(await getCachedTodayNST());
  const active = getActiveFeaturedEvent(todayYmd);
  if (!active?.home) return null;

  return (
    <Suspense fallback={<FeaturedEventHomeBanner event={active}>{null}</FeaturedEventHomeBanner>}>
      <ActiveEventHomeCardContent todayYmd={todayYmd} />
    </Suspense>
  );
}

async function ActiveEventHomeCardContent({ todayYmd }: { todayYmd: string }) {
  const data = await loadActiveFeaturedEvent(todayYmd);
  if (!data || !data.event.home || !data.lists.length) return null;

  return (
    <FeaturedEventHomeBanner event={data.event}>
      <FeaturedListsGrid
        lists={data.lists.slice(0, 3)}
        utmContent={data.event.home.utmContent}
        isSmall
      />
    </FeaturedEventHomeBanner>
  );
}

export function WinterStarlightCelebrationHomeCard() {
  return (
    <Suspense fallback={<WinterStarlightHomeCard>{null}</WinterStarlightHomeCard>}>
      <WinterStarlightCelebrationHomeCardContent />
    </Suspense>
  );
}

async function WinterStarlightCelebrationHomeCardContent() {
  const lists = await getCachedEventEditionLists(WINTER_STARLIGHT_CATEGORY, WINTER_STARLIGHT_YEAR);
  if (!lists.length) return null;

  return (
    <WinterStarlightHomeCard>
      <FeaturedListsGrid lists={lists.slice(0, 3)} utmContent="winter-lists" isSmall />
    </WinterStarlightHomeCard>
  );
}

export function LatestNcMallHomeCard() {
  return (
    <Suspense
      fallback={
        <HomeCard title="New in NC Mall" color="#BED754" image={'/icons/nc.png'} isLoading />
      }
    >
      <LatestNcMallHomeCardContent />
    </Suspense>
  );
}

async function LatestNcMallHomeCardContent() {
  const t = await getTranslations();
  const items = await getCachedLatestNcMallItems();

  return (
    <HomeCard
      utm_content="latest-nc-mall"
      href="/search?s=&type[]=ncBuyable&sortBy=added&sortDir=desc"
      color="#BED754"
      title={t('HomePage.new-in-nc-mall')}
      image={'/icons/nc.png'}
      items={items}
    />
  );
}

export function LeavingNcMallHomeCard() {
  return (
    <Suspense
      fallback={
        <HomeCard
          title="Leaving NC Mall"
          color="#CB9DF0"
          image="https://images.neopets.com/themes/h5/altadorcup/images/calendar-icon.png"
          h={70}
          w={70}
          showMallLeaveDate
          perPage={6}
          isLoading
        />
      }
    >
      <LeavingNcMallHomeCardContent />
    </Suspense>
  );
}

async function LeavingNcMallHomeCardContent() {
  const t = await getTranslations();
  const items = await getCachedLeavingNcMallItems();

  return (
    <HomeCard
      showMallLeaveDate
      href="/mall/leaving"
      utm_content="leaving-nc-mall"
      color="#CB9DF0"
      image="https://images.neopets.com/themes/h5/altadorcup/images/calendar-icon.png"
      items={items}
      title={t('HomePage.leaving-nc-mall')}
      h={70}
      w={70}
      perPage={6}
    />
  );
}

export function RainbowPoolHomeCard() {
  return (
    <Suspense
      fallback={
        <HomeCard
          title="Rainbow Pool"
          color="#83dfff"
          image="https://images.neopets.com/themes/h5/basic/images/fondipdye-icon.png"
          href="/rainbow-pool"
          utm_content="home-rainbow-pool"
          h={50}
          w={50}
          perPage={6}
          isLoading
        />
      }
    >
      <RainbowPoolHomeCardContent />
    </Suspense>
  );
}

async function RainbowPoolHomeCardContent() {
  const [t, format] = await Promise.all([getTranslations(), getFormatter()]);
  const combos = await loadRecentlyReleasedCombos(12);

  return (
    <HomeCard
      color="#83dfff"
      image="https://images.neopets.com/themes/h5/basic/images/fondipdye-icon.png"
      title={t('HomePage.rainbow-pool')}
      href="/rainbow-pool"
      utm_content="home-rainbow-pool"
      h={50}
      w={50}
      perPage={6}
      bodyRows={combos.map((combo) => (
        <ComboTile
          key={combo.href}
          combo={combo}
          layout="row"
          releasedLabel={format.dateTime(combo.addedAt, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })}
        />
      ))}
    />
  );
}
