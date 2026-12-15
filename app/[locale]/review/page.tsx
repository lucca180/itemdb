import type { Metadata } from 'next';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { getStaticAppMetadata } from '@app/utils/appPage';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import { SetMainColor } from '@components/Layout/SetMainColor';
import { ReviewLanding } from '@components/Hubs/RestockReview/ReviewLanding';
import { ReviewPrelaunch } from '@components/Hubs/RestockReview/ReviewPrelaunch';
import {
  REVIEW_LAUNCH_AT_MS,
  REVIEW_YEAR,
  parseRestockReview,
} from '@components/Hubs/RestockReview/reviewLandingShared';
import { getServerCurrentUser } from '@utils/auth/getServerCurrentUser';
import { routing } from '@utils/locales';
import prisma from '@utils/prisma';

const REVIEW_OG_IMAGE = {
  url: 'https://itemdb.com.br/hub/review-2026.png',
  width: 1200,
  height: 630,
};

type ReviewPageProps = {
  searchParams: Promise<{ preview?: string; as?: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('ReviewLanding');

  const title = t('seo-title', { year: REVIEW_YEAR });
  const metadata = await getStaticAppMetadata({
    title,
    description: t('seo-description', { year: REVIEW_YEAR }),
    pathname: '/review',
  });

  return {
    ...metadata,
    title: { absolute: title },
    twitter: { ...metadata.twitter, card: 'summary_large_image' },
    openGraph: {
      ...metadata.openGraph,
      images: [{ ...REVIEW_OG_IMAGE, alt: title }],
    },
  };
}

async function loadReviewPageState(searchParams: ReviewPageProps['searchParams']) {
  await connection();
  const [query, { user }] = await Promise.all([searchParams, getServerCurrentUser()]);
  const nowMs = Date.now();

  // admins can preview the page before launch; in dev anyone can
  const canPreview = user?.isAdmin || process.env.NODE_ENV === 'development';
  const previewMode = canPreview ? query.preview : undefined;
  const isLive =
    previewMode === 'live'
      ? true
      : previewMode === 'prelaunch'
        ? false
        : nowMs >= REVIEW_LAUNCH_AT_MS;

  if (!isLive) {
    return { isLive: false as const, nowMs };
  }

  // ?as=<user_id> opens someone else's Restock chapter, for QA (same access as ?preview)
  const reviewUserId = canPreview && query.as ? query.as : user?.id;

  let restock = null;
  if (reviewUserId) {
    const wrapped = await prisma.restockWrapped.findUnique({
      where: {
        user_id_dateType: {
          user_id: reviewUserId,
          dateType: String(REVIEW_YEAR),
        },
      },
      select: { sessionText: true },
    });
    restock = parseRestockReview(wrapped?.sessionText);
  }

  return {
    isLive: true as const,
    // with ?as, the page renders as that user even when the viewer is logged out (dev only)
    isLoggedIn: Boolean(reviewUserId),
    username: user?.username || user?.neopetsUser || null,
    restock,
  };
}

export default function ReviewPage({ searchParams }: ReviewPageProps) {
  return (
    <Suspense fallback={<AppServerLayoutSkeleton />}>
      <SetMainColor color="#D2FF72" />
      <ReviewPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ReviewPageContent({ searchParams }: ReviewPageProps) {
  const state = await loadReviewPageState(searchParams);

  if (!state.isLive) {
    return (
      <ReviewPrelaunch
        year={REVIEW_YEAR}
        initialNowMs={state.nowMs}
        launchAtMs={REVIEW_LAUNCH_AT_MS}
      />
    );
  }

  return (
    <ReviewLanding
      year={REVIEW_YEAR}
      isLoggedIn={state.isLoggedIn}
      username={state.username}
      restock={state.restock}
    />
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
