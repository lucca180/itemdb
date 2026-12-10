import type { BreadcrumbItem } from '@components/Breadcrumbs/types';
import { getCachedNow } from '@utils/getCachedNow';
import { getArticleWashColor } from '@utils/wp/articleAccentColor';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { WP_Article } from '@types';

export type ArticlePageLabels = {
  breadcrumbList: BreadcrumbItem[];
  postedAt: string;
  /** null when the post was never edited after being published */
  updatedAt: string | null;
  recommendedArticles: string;
};

export async function buildArticlePageProps(post: WP_Article): Promise<ArticlePageLabels> {
  const [t, formatter, now] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getCachedNow(),
  ]);
  const publishedAt = new Date(post.date);
  const updatedAt = new Date(post.updated);

  return {
    breadcrumbList: [
      { position: 1, name: t('Layout.home'), item: '/' },
      { position: 2, name: t('Layout.articles'), item: '/articles' },
      { position: 4, name: post.title, item: `/articles/${post.slug}` },
    ],
    postedAt: t('Articles.posted-at-date', {
      date: formatter.dateTime(publishedAt, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    }),
    updatedAt:
      updatedAt > publishedAt
        ? t('Articles.updated-x', {
            // `now` is cached for a few minutes, so it can be older than a fresh edit ("in 4 minutes")
            x: formatter.relativeTime(updatedAt, Math.max(now, updatedAt.getTime())),
          })
        : null,
    recommendedArticles: t('Articles.recommended-articles'),
  };
}

/** Nav tint: same color and alpha as the item page. */
export function getArticleMainColor(post: WP_Article) {
  return `${getArticleWashColor(post.palette?.main.hex).hex()}66`;
}
