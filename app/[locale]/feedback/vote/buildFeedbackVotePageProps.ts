import 'server-only';

import { getTranslations } from 'next-intl/server';
import type { BreadcrumbItem } from '@components/Breadcrumbs/types';
import type { BanReason } from '@components/Feedback/BannedNotice';
import { buildFeedbackProtectedPageProps } from '../buildFeedbackProtectedPageProps';

export type FeedbackVotePageLabels = {
  shouldShowReminder: boolean;
  showLowXpWarning: boolean;
  banReason: BanReason | null;
  breadcrumbList: BreadcrumbItem[];
  heading: string;
  description: string;
};

export async function buildFeedbackVotePageProps(locale: string): Promise<FeedbackVotePageLabels> {
  const [{ shouldShowReminder, showLowXpWarning, banReason }, t] = await Promise.all([
    buildFeedbackProtectedPageProps(locale, '/feedback/vote'),
    getTranslations(),
  ]);

  return {
    shouldShowReminder,
    showLowXpWarning,
    banReason,
    breadcrumbList: [
      { position: 1, name: t('Layout.home'), item: '/' },
      { position: 2, name: t('Layout.feedback'), item: '/feedback' },
      { position: 3, name: t('Feedback.feedback-voting'), item: '/feedback/vote' },
    ],
    heading: t('Feedback.vote-page-heading'),
    description: t('Feedback.vote-page-description'),
  };
}
