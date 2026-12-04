'use client';

import { Button, Text } from '@chakra-ui/react';
import { useTranslations } from 'next-intl';
import { ComponentType, useMemo, useRef, useState } from 'react';
import { ReviewTrackContext, reviewTracker } from '@components/Hubs/RestockReview/reviewAnalytics';
import { RESTOCKER_TYPES, RestockReviewData, RestockerType } from './mockData';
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

/** Demo only: the data with another type, its score swapped with the highest one. */
export const withType = (data: RestockReviewData, type: RestockerType): RestockReviewData => {
  const scores = { ...data.typeScores };
  const top = Math.max(...RESTOCKER_TYPES.map((other) => scores[other] ?? 0));
  const current = scores[type] ?? 0;
  const topType = RESTOCKER_TYPES.find((other) => scores[other] === top);
  if (topType) scores[topType] = current;
  scores[type] = top;

  return { ...data, type, typeScores: scores };
};

type ReviewStoriesProps = {
  data: RestockReviewData;
  onExit?: () => void;
  /** Shows the demo debug toolbar & top notice (default true for /demo). */
  demo?: boolean;
};

export const ReviewStories = ({ data, onExit, demo = true }: ReviewStoriesProps) => {
  const t = useTranslations('RestockReview');
  // demo only: remounts the player on the type slide with another restocker type
  const [debugType, setDebugType] = useState<{ key: number; type: RestockerType } | null>(null);
  const shown = debugType ? withType(data, debugType.type) : data;
  const track = useMemo(() => reviewTracker(demo ? null : 'restock'), [demo]);
  const loggedResult = useRef(false);
  const slides = getRestockSlides(shown);
  const typeIndex = slides.findIndex(({ Slide }) => Slide === TypeSlide);

  const handleSlideChange = (index: number) => {
    if (index !== typeIndex || loggedResult.current) return;
    loggedResult.current = true;
    track('review-result', { type: shown.type });
  };

  const jumpToType = (type: RestockerType) =>
    setDebugType((prev) => ({ key: (prev?.key ?? 0) + 1, type }));

  const debugButtons = (
    <>
      <Text fontSize="11px" fontWeight={700} color="whiteAlpha.700">
        Debug
      </Text>
      {RESTOCKER_TYPES.map((type) => (
        <Button key={type} size="2xs" variant="subtle" onClick={() => jumpToType(type)}>
          {t(`type-${type}`)}
        </Button>
      ))}
    </>
  );

  return (
    <ReviewTrackContext value={track}>
      <StoriesPlayer
        key={debugType?.key ?? 0}
        initialIndex={debugType ? typeIndex : undefined}
        brand={t('brand', { year: shown.year })}
        handle={`@${shown.username}`}
        notice={demo ? undefined : null}
        onExit={onExit}
        stories={slides.map(({ theme, Slide }) => ({
          theme,
          render: (colors) => <Slide data={shown} theme={colors} />,
          // the last slide has its own story image
          shareable: Slide !== ShareSlide,
        }))}
        share={{
          fileName: `itemdb-restock-review-${shown.year}`,
          title: t('seo-title', { year: shown.year }),
          text: t('share-text', { year: shown.year }),
        }}
        toolbar={demo ? debugButtons : undefined}
        onSlideChange={handleSlideChange}
      />
    </ReviewTrackContext>
  );
};
