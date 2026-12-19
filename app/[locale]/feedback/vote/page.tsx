import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Heading, Text } from '@chakra-ui/react';
import { SetMainColor } from '@components/Layout/SetMainColor';
import AppServerLayoutSkeleton from '@components/Layout/AppServerLayoutSkeleton';
import HeaderCard from '@components/Card/HeaderCard';
import { BannedNotice } from '@components/Feedback/BannedNotice';
import { BreadcrumbsView } from '@components/Breadcrumbs/BreadcrumbsView';
import { getStaticAppMetadata } from '@app/utils/appPage';
import { routing } from '@utils/locales';
import { getTranslations } from 'next-intl/server';
import { buildFeedbackVotePageProps } from './buildFeedbackVotePageProps';
import { FeedbackVotePageClient } from './FeedbackVotePageClient';

const mainColor = '#4A5568c7';

type FeedbackVotePageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    target?: string;
    wishlist?: string;
    order?: string;
  }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await getStaticAppMetadata({
    title: t('Feedback.voting-feedback'),
    description: t('Feedback.feedback-system-description'),
    pathname: '/feedback/vote',
    noindex: true,
  });
}

export default function FeedbackVotePage({ params, searchParams }: FeedbackVotePageProps) {
  return (
    <Suspense fallback={<AppServerLayoutSkeleton />}>
      <FeedbackVotePageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function FeedbackVotePageContent({ params, searchParams }: FeedbackVotePageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const labels = await buildFeedbackVotePageProps(locale);

  return (
    <>
      <SetMainColor color={mainColor} />
      <HeaderCard
        image={{
          src: 'https://images.neopets.com/altador/altadorcup/link_images/2008/help_me_decide.gif',
          alt: 'quiz-giver thumbnail',
        }}
        breadcrumb={
          <BreadcrumbsView breadcrumbList={labels.breadcrumbList} locale={locale} useAppDir />
        }
      >
        <Heading as="h1" size="lg">
          {labels.heading}
        </Heading>
        <Text fontSize={{ base: 'sm', md: undefined }}>{labels.description}</Text>
      </HeaderCard>
      {labels.banReason ? (
        <BannedNotice reason={labels.banReason} />
      ) : (
        <FeedbackVotePageClient
          shouldShowReminder={labels.shouldShowReminder}
          showLowXpWarning={labels.showLowXpWarning}
          target={query.target}
          wishlist={query.wishlist}
          order={query.order}
        />
      )}
    </>
  );
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
