'use client';

import { useTranslations } from 'next-intl';
import { ComponentType, useMemo, useRef } from 'react';
import { ReviewTrackContext, reviewTracker } from '@components/Hubs/RestockReview/reviewAnalytics';
import { RestockReviewData } from './mockData';
import {
  CommunitySlide,
  FastestSlide,
  FavoriteSlide,
  HeatmapSlide,
  HoursSlide,
  IntroSlide,
  LossSlide,
  ShopSlide,
  SlideProps,
  TopBoughtSlide,
  TypeSlide,
} from './ReviewSlides';
import { ShareSlide } from './ReviewShare';
import { SlideTheme } from './reviewTheme';
import { StoriesPlayer } from './StoriesPlayer';

type RestockSlide = {
  theme: SlideTheme;
  Slide: ComponentType<SlideProps>;
  /** Leaves the slide out for users without data for it. */
  skip?: (data: RestockReviewData) => boolean;
};

const RESTOCK_SLIDES: RestockSlide[] = [
  { theme: 'lime', Slide: IntroSlide },
  { theme: 'dark', Slide: HoursSlide },
  { theme: 'dark', Slide: ShopSlide },
  { theme: 'dark', Slide: FavoriteSlide },
  { theme: 'dark', Slide: TopBoughtSlide },
  { theme: 'cream', Slide: FastestSlide, skip: (data) => !data.fastest },
  { theme: 'loss', Slide: LossSlide },
  { theme: 'dark', Slide: HeatmapSlide },
  { theme: 'dark', Slide: CommunitySlide },
  { theme: 'cream', Slide: TypeSlide },
  { theme: 'dark', Slide: ShareSlide },
];

/** The slides of one user: no fastest buy slide without a buy with a trusted restock time. */
export const getRestockSlides = (data: RestockReviewData) =>
  RESTOCK_SLIDES.filter(({ skip }) => !skip?.(data));

type ReviewStoriesProps = {
  data: RestockReviewData;
  onExit?: () => void;
};

export const ReviewStories = ({ data, onExit }: ReviewStoriesProps) => {
  const t = useTranslations('RestockReview');
  const track = useMemo(() => reviewTracker('restock'), []);
  const loggedResult = useRef(false);
  const slides = getRestockSlides(data);
  const typeIndex = slides.findIndex(({ Slide }) => Slide === TypeSlide);

  const handleSlideChange = (index: number) => {
    if (index !== typeIndex || loggedResult.current) return;
    loggedResult.current = true;
    track('review-result', { type: data.type });
  };

  return (
    <ReviewTrackContext value={track}>
      <StoriesPlayer
        brand={t('brand', { year: data.year })}
        handle={`@${data.username}`}
        onExit={onExit}
        stories={slides.map(({ theme, Slide }) => ({
          theme,
          render: (colors) => <Slide data={data} theme={colors} />,
          // the last slide has its own story image
          shareable: Slide !== ShareSlide,
        }))}
        share={{
          fileName: `itemdb-restock-review-${data.year}`,
          title: t('seo-title', { year: data.year }),
          text: t('share-text', { year: data.year }),
        }}
        onSlideChange={handleSlideChange}
      />
    </ReviewTrackContext>
  );
};
